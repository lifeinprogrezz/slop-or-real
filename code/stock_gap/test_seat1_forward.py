"""Unit tests of seat1_forward.py: the calendar, the verdict arithmetic by hand, the order guard and the truncation test.
  python3 -I test_seat1_forward.py"""
import json, os, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import seat1_curve as s
import seat1_forward as f
from test_seat1_curve import mkdata, STD

D16, D17, D18, D21, D22, D23 = '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23'


def trigs(days, extra=()):
    """Three AAA and two BBB triggers a day that pass the k = 1 gate at 250-1,000 USD."""
    out = []
    for day in days:
        t0 = s.day_bounds(day)[0]
        out += [(t0 + 3600 * h, 'AAA', -1, {250: 99.0, 500: 99.1, 1000: 99.2}, STD) for h in (1, 3, 5)]
        out += [(t0 + 3600 * h, 'BBB', -1, {250: 99.2, 500: 99.3, 1000: 99.4}, STD) for h in (2, 4)]
    return out + list(extra)


class Calendar(unittest.TestCase):
    def test_market_days_drop_weekends_and_holidays(self):
        self.assertEqual(f.market_days('2026-12-18', '2026-12-28'),
                         ['2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28'])
        self.assertEqual(f.market_days('2026-12-31', '2027-01-04'), ['2026-12-31', '2027-01-04'])
        self.assertEqual(f.market_days('2027-01-15', '2027-01-19'), ['2027-01-15', '2027-01-19'])   # 01-18 is a US holiday
        self.assertEqual(f.market_days('2027-02-12', '2027-02-16'), ['2027-02-12', '2027-02-16'])   # 02-15 is a US holiday

    def test_windows(self):
        days = [D16, D17, D18, D21, D22]
        self.assertEqual(f.windows(D21, days), [(D18, [D21])])                    # no curve was frozen before 12-18
        self.assertEqual(f.windows(D22, days), [(D21, [D22]), (D18, [D21, D22])])

    def test_pending_in_order_and_only_closed_days(self):
        with tempfile.TemporaryDirectory() as tmp:
            now = s.day_bounds(D22)[1] + 3600                                     # 2026-12-23 02:00 UTC
            self.assertEqual(f.pending(tmp, now), [D21, D22])
            with open(os.path.join(tmp, f'curve-{D21}.json'), 'w') as fh: fh.write('{}')
            self.assertEqual(f.pending(tmp, now), [D22])
            self.assertEqual(f.pending(tmp, s.day_bounds(D22)[1] + 60), [])     # the close margin has not passed


class Verdict(unittest.TestCase):
    def runs(self, trades=(6, 5)):
        return [{'net': 6.0, 'trades': trades[0], 'by_ticker': {'AAA': [2.5, 2.5], 'BBB': [1.0]}},
                {'net': 5.0, 'trades': trades[1], 'by_ticker': {'AAA': [3.0], 'BBB': [2.0]}}]

    def test_hand_case_unhedged(self):
        v = f.verdict(self.runs(), server=13.0, hedge_month=0.0)
        self.assertAlmostEqual(v['net_days'], 11.0)
        self.assertAlmostEqual(v['window_cost'], 13.0 * 2 / 21)                   # 1.238095
        self.assertAlmostEqual(v['net'], 11.0 - 1.238095, places=5)
        self.assertEqual((v['best_ticker'], v['trades']), ('AAA', 11))
        self.assertAlmostEqual(v['net_without_best'], 11.0 - 1.238095 - 8.0, places=5)
        self.assertIs(v['passes'], True)

    def test_hand_case_hedged_fails_without_best(self):
        v = f.verdict(self.runs(), server=13.0, hedge_month=21.0)                 # window cost (13 + 21) x 2 / 21 = 3.238095
        self.assertAlmostEqual(v['net'], 7.761905, places=5)
        self.assertAlmostEqual(v['net_without_best'], -0.238095, places=5)
        self.assertIs(v['passes'], False)

    def test_nine_trades_fail(self):
        self.assertIs(f.verdict(self.runs((5, 4)), 13.0, 0.0)['passes'], False)

    def test_one_day_is_not_a_verdict(self):
        v = f.verdict(self.runs()[:1], 13.0, 0.0)
        self.assertIsNone(v['passes'])
        self.assertAlmostEqual(v['window_cost'], 13.0 / 21)

    def test_cash(self):
        v = f.verdict(None, 13.0, 0.0, n_days=2)
        self.assertEqual((v['net'], v['trades'], v['passes']), (0.0, 0, False))


class Step(unittest.TestCase):
    def test_step_scores_the_frozen_curves_and_refits(self):
        data = mkdata(trigs([D16, D17, D18, D21, D22]), days=(D16, D17, D18, D21, D22))
        fr18 = f.freeze(data, D18)
        self.assertEqual((fr18['frozen_at'], fr18['train_days'], fr18['test_days']), (D18, [D16, D17, D18], []))
        fr21 = f.step(data, D21, {D18: fr18})
        self.assertEqual([x['frozen_at'] for x in fr21['scores']], [D18])
        self.assertEqual(fr21['curve']['train_days'], [D16, D17, D18, D21])
        out = f.step(data, D22, {D18: fr18, D21: fr21['curve']})
        self.assertEqual([(x['frozen_at'], x['test_days']) for x in out['scores']], [(D21, [D22]), (D18, [D21, D22])])
        self.assertTrue(all(x['frozen_match'] for x in out['scores']))
        two = out['scores'][1]
        rows = [r for r in two['verdict'] if r['recipe']]
        self.assertTrue(rows)
        for r in rows:                                                            # the verdict rows hold the frozen choices
            c = next(c for c in fr18['curve'] if c['C'] == r['C'] and c['arm'] == r['arm'])
            self.assertEqual((r['recipe'], r['tickers']), (c['recipe'], c['tickers']))
            self.assertIsNotNone(r['passes'])
        self.assertTrue(all(r['passes'] is None for r in out['scores'][0]['verdict'] if r['recipe']))   # one day only
        self.assertIn('| Capital |', f.render(out, 'test'))

    def test_step_needs_the_frozen_curve_of_the_day_before(self):
        data = mkdata(trigs([D16, D17, D18, D21, D22]), days=(D16, D17, D18, D21, D22))
        with self.assertRaises(SystemExit):
            f.step(data, D22, {D18: f.freeze(data, D18)})                        # curve-2026-12-21 is missing

    def test_a_refit_that_differs_from_the_committed_curve_is_refused(self):
        # Amendment 4 item 1: the verdict is of the committed choice. A refit that differs writes nothing.
        data = mkdata(trigs([D16, D17, D18, D21]), days=(D16, D17, D18, D21))
        good = json.loads(json.dumps(s.rnd(f.freeze(data, D18))))                 # as read back from the committed file
        self.assertTrue(f.step(data, D21, {D18: good})['scores'][0]['frozen_match'])
        def changed(edit):
            fr = json.loads(json.dumps(good))
            edit(fr)
            return fr
        row = lambda fr: next(c for c in fr['curve'] if c['recipe'])
        rec = lambda fr: next(r for r in fr['recipes'] if r['exists'])
        key = lambda fr: next(iter(fr['sides']))
        for edit in (lambda fr: row(fr).__setitem__('tickers', ['ZZZ']),          # another choice
                     lambda fr: row(fr).__setitem__('K', row(fr)['K'] + 1.0),     # another capital need
                     lambda fr: rec(fr).__setitem__('train_net', rec(fr)['train_net'] + 0.5),    # another training result
                     lambda fr: fr['cq']['central'].__setitem__('50', 0.5),      # another depth factor
                     lambda fr: fr['sides'][key(fr)].__setitem__('stock', fr['sides'][key(fr)]['stock'] + 1.0)):   # another inventory
            with self.assertRaises(SystemExit):
                f.step(data, D21, {D18: changed(edit)})

    def test_a_curve_frozen_before_amendment_4_has_no_sides_and_is_still_scored(self):
        data = mkdata(trigs([D16, D17, D18, D21]), days=(D16, D17, D18, D21))
        old = json.loads(json.dumps(s.rnd(f.freeze(data, D18))))
        del old['sides']                                                          # curve-2026-12-18.json was written without it
        self.assertTrue(f.step(data, D21, {D18: old})['scores'][0]['frozen_match'])

    def test_the_order_guard_also_holds_for_a_dropped_day(self):
        data = mkdata(trigs([D16, D17, D18, D21]), days=(D16, D17, D18, D21, D22))
        data['days'][D22]['max_gap'] = 3 * 3600.0
        with self.assertRaises(SystemExit):
            f.step(data, D22, {D18: f.freeze(data, D18)})                        # curve-2026-12-21 is not committed

    def test_a_sides_file_completes_a_curve_frozen_before_amendment_4(self):
        with tempfile.TemporaryDirectory() as tmp:
            for name, obj in (('curve-2026-12-18.json', {'curve': [], 'recipes': []}),
                              ('sides-2026-12-18.json', {'frozen_at': D18, 'sides': {'250-1-lean': {'side': {'BOT': 1}, 'stock': 262.5}}}),
                              ('curve-2026-12-21.json', {'curve': [], 'recipes': [], 'sides': {'a': 1}}),
                              ('score-2026-12-21.json', {'day': D21})):
                with open(os.path.join(tmp, name), 'w') as fh:
                    json.dump(obj, fh)
            fr = f.read_frozen(tmp)
            self.assertEqual(sorted(fr), [D18, D21])
            self.assertEqual(fr[D18]['sides'], {'250-1-lean': {'side': {'BOT': 1}, 'stock': 262.5}})
            self.assertEqual(fr[D21]['sides'], {'a': 1})

    def test_freeze_stores_the_inventory_side_of_each_recipe(self):
        data = mkdata(trigs([D16, D17, D18]), days=(D16, D17, D18))
        fr = f.freeze(data, D18)
        have = {f"{r['q']}-{r['n']}-{r['k']}" for r in fr['recipes'] if r['exists']}
        self.assertTrue(have)
        self.assertEqual(set(fr['sides']), have)
        for k, v in fr['sides'].items():
            self.assertEqual(set(v), {'side', 'stock'})
            self.assertTrue(v['side'])

    def test_half_day_is_flagged_in_the_table(self):
        self.assertIn('2026-12-24', f.HALF_DAYS)
        out = {'day': '2026-12-24', 'dropped': False, 'scores': [],
               'curve': {'train_days': ['2026-12-24'], 'cq': {'central': {}}, 'cq_count': {}, 'curve': []}}
        self.assertIn('half day', f.render(out, 'test'))
        self.assertNotIn('half day', f.render(dict(out, day='2026-12-23'), 'test'))

    def test_a_file_is_written_whole_or_not_at_all(self):
        with tempfile.TemporaryDirectory() as tmp:
            f._write(tmp, 'a.json', '{"x": 1}\n', False)
            self.assertEqual(sorted(os.listdir(tmp)), ['a.json'])                 # no temporary file is left
            with self.assertRaises(SystemExit):
                f._write(tmp, 'a.json', 'other', False)                           # written once
            with open(os.path.join(tmp, 'a.json')) as fh:
                self.assertEqual(fh.read(), '{"x": 1}\n')

    def test_truncation_later_days_do_not_change_the_step(self):
        base = trigs([D16, D17, D18, D21])
        t0 = s.day_bounds(D22)[0]
        later = [(t0 + 600 * i, tk, -1, {250: 90.0, 500: 90.0, 1000: 90.0}, STD) for i in range(1, 30) for tk in ('AAA', 'BBB')]
        days = (D16, D17, D18, D21)
        a = mkdata(base, days=days)
        b = mkdata(base + later, days=days)                                       # the same days, with rows of the next day in the data
        fa, fb = f.freeze(a, D18), f.freeze(b, D18)
        self.assertEqual(json.dumps(s.rnd(f.step(a, D21, {D18: fa})), sort_keys=True),
                         json.dumps(s.rnd(f.step(b, D21, {D18: fb})), sort_keys=True))

    def test_dropped_day(self):
        data = mkdata(trigs([D16, D17, D18]), days=(D16, D17, D18, D21))
        data['days'][D21]['max_gap'] = 3 * 3600.0
        out = f.step(data, D21, {D18: f.freeze(data, D18)})
        self.assertEqual((out['dropped'], out['scores']), (True, []))
        self.assertEqual(out['curve'], {'day': D21, 'dropped': True, 'max_gap_s': 3 * 3600.0})


if __name__ == '__main__':
    unittest.main()
