"""Unit tests of seat1_curve.py: one hand-computed case per cost line, plus the truncation test.
  python3 -I test_seat1_curve.py"""
import os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import seat1_curve as s

REG, PRE = 'US_EQUITIES_REGULAR', 'US_EQUITIES_PRE_MARKET'
D1, D2, D3 = '2026-12-16', '2026-12-17', '2026-12-18'


def bp(est=100.0, px=100.2, session=REG, avail=True):
    return {'st': 200, 'est': str(est), 'px': str(px), 'session': session, 'avail': avail}


def probe(t, k, tid, d, prices, ticker='AAA', est=100.0, px=100.2, session=REG):
    """prices: {size: token price per share}; decimals 6, mult 1 (one share = 1e6 raw)."""
    sizes = {}
    for q in s.SIZES:
        if q not in prices:
            sizes[str(q)] = {'jup': {'st': 400}, 'shares': None, 'bp': None}
            continue
        sh = q / prices[q]
        j = {'st': 200, 'in': q * 1e6, 'out': sh * 1e6} if d < 0 else {'st': 200, 'in': sh * 1e6, 'out': q * 1e6}
        sizes[str(q)] = {'jup': j, 'shares': sh, 'bp': bp(est, px, session)}
    return {'t': t, 'k': k, 'id': tid, 'ticker': ticker, 'dir': d, 'mult': 1.0, 'sizes': sizes}


def mkdata(trigs, days=(D1, D2, D3), P0=100.0, tickers=('AAA', 'BBB')):
    """trigs: list of (t, ticker, d, {size: price}, {k: dt}) with D and F at the given delays."""
    triggers, probes = [], {}
    for i, (t, tk, d, prices, delays) in enumerate(trigs):
        tid = f'{tk}-{i}'
        triggers.append({'t': t, 'id': tid, 'ticker': tk, 'dir': d, 'small': False})
        probes[tid] = {k: probe(t + dt, k, tid, d, prices, tk) for k, dt in delays.items()}
    dd = {}
    for day in days:
        t0, t1 = s.day_bounds(day)
        dd[day] = {'t0': t0, 't1': t1, 'P0': {t: P0 for t in tickers}, 'weekend': False, 'max_gap': 10.0}
    return {'tickers': list(tickers), 'decimals': {t: 6 for t in tickers}, 'triggers': sorted(triggers, key=lambda r: r['t']),
            'probes': probes, 'days': dd}


T0 = s.day_bounds(D1)[0]
STD = {0: 1, 5: 6, 30: 31}


class Leg(unittest.TestCase):
    def test_broker_fill_at_f(self):
        p = probe(0, 0, 'x', -1, {250: 100.0})
        a = s.leg(p, -1, 250, 1e6, 0.5)
        self.assertAlmostEqual(a['fill'], 100.1)               # 100 + 0.5 x 0.2
        self.assertAlmostEqual(a['gap'], 0.1)                  # -1 x (100 - 100.1)
        b = s.leg(p, -1, 250, 1e6, 0.69)
        self.assertAlmostEqual(b['fill'], 100.138)
        self.assertAlmostEqual(b['gap'], 0.138)

    def test_whole_share_floor(self):
        p = probe(0, 0, 'x', -1, {250: 40.0}, session=PRE)
        self.assertEqual(s.leg(p, -1, 250, 1e6, 0.5)['sh'], 6)            # floor(250 / 40 = 6.25)
        p = probe(0, 0, 'x', -1, {250: 40.0}, session=REG)
        self.assertAlmostEqual(s.leg(p, -1, 250, 1e6, 0.5)['sh'], 6.25)
        p = probe(0, 0, 'x', -1, {250: 300.0}, session='US_EQUITIES_OVERNIGHT')
        lg = s.leg(p, -1, 250, 1e6, 0.5)
        self.assertEqual(lg['sh'], 0)                                       # floor(0.833) = 0
        self.assertFalse(s.whole_share_ok(lg))

    def test_no_quote(self):
        p = probe(0, 0, 'x', -1, {250: 100.0})
        self.assertEqual(s.leg(p, -1, 750, 1e6, 0.5), ('miss', 'no_quote'))    # one recorded size: no line
        p['sizes']['250']['bp'] = {'st': 200, 'est': None, 'px': None, 'session': REG, 'avail': False}
        self.assertEqual(s.leg(p, -1, 250, 1e6, 0.5), ('miss', 'no_quote'))

    def test_line_for_unrecorded_size(self):
        p = probe(0, 0, 'x', -1, {250: 100.0, 500: 100.1, 1000: 100.3})
        tp, mark = s.token_price(p, -1, 750, 1e6)
        self.assertEqual(mark, 'X')
        self.assertAlmostEqual(tp, 100.2)                       # b = 116.667 / 291666.7 = 0.0004, a = 99.9
        p = probe(0, 0, 'x', 1, {250: 100.0, 500: 100.1, 1000: 100.3})   # selling: a rising price is forbidden -> b = 0
        tp, _ = s.token_price(p, 1, 2000, 1e6)
        self.assertAlmostEqual(tp, (100.0 + 100.1 + 100.3) / 3)
        self.assertEqual(s.token_price(p, 1, 500, 1e6)[1], 'M')

    def test_gate(self):
        p = probe(0, 0, 'x', -1, {250: 99.5})
        dl = s.leg(p, -1, 250, 1e6, s.GATE_F)
        # sh = 250 / 99.5 = 2.5125628; gap = 100.1 - 99.5 = 0.6; sh x gap = 1.5075377
        self.assertAlmostEqual(s.gate_value(dl, 1), 1.5075377 - 0.06 - 0.50, places=6)
        self.assertAlmostEqual(s.gate_value(dl, 'lean'), 1.5075377 - 0.56, places=6)
        self.assertAlmostEqual(s.gate_value(dl, 3), 1.5075377 - 0.06 - 0.50 / 3, places=6)
        p = probe(0, 0, 'x', -1, {250: 99.9})
        self.assertLess(s.gate_value(s.leg(p, -1, 250, 1e6, 0.5), 1), 0)   # 2.5025 x 0.2 - 0.56 = -0.0595

    def test_small_trigger(self):
        p = probe(0, 0, 'x', -1, {250: 99.5})
        self.assertAlmostEqual(s.leg(p, -1, 250, 1e6, 0.5, small=True)['gap'], 0.6 * 0.9)


    def test_cq_on_unrecorded_size(self):
        # Item 9: line a = 99.9, b = 0.0004 through 250-1,000. q = 2,000, ref = 1,000: line(ref) = 100.3, line(q) = 100.7.
        p = probe(0, 0, 'x', -1, {250: 100.0, 500: 100.1, 1000: 100.3})
        self.assertAlmostEqual(s.token_price(p, -1, 2000, 1e6)[0], 100.7)                 # c_q = 1: the line
        self.assertAlmostEqual(s.token_price(p, -1, 2000, 1e6, cq=2.0)[0], 100.3 + 2 * 0.4)   # 101.1
        self.assertAlmostEqual(s.token_price(p, -1, 25, 1e6, cq=0.5)[0], 100.0 + 0.5 * (-0.09))  # ref 250: 100.0, line(25) = 99.91
        self.assertAlmostEqual(s.token_price(p, -1, 750, 1e6, cq=2.0)[0], 100.2)           # recorded size, quote missing: line only

    def test_cq_scenario_config(self):
        sc = s.scenarios({'2000': 1.2})
        self.assertEqual([sc[k]['cq'][2000] for k in ('central', 'pess', 'opt')], [1.2, 1.2, 1.2])
        sc = s.scenarios({'central': {'2000': 1.0}, 'pess': {'2000': 1.5}})
        self.assertEqual((sc['pess']['cq'][2000], sc['opt']['cq']), (1.5, {}))

    def test_cq_estimate(self):
        # A probe that holds 2,000 at 100.9: (100.9 - 100.3) / (100.7 - 100.3) = 1.5.
        p = probe(0, 0, 'x', -1, {250: 100.0, 500: 100.1, 1000: 100.3})
        p['sizes']['2000'] = {'jup': {'st': 200, 'in': 2000e6, 'out': 2000 / 100.9 * 1e6}, 'bp': None}
        self.assertAlmostEqual(s.cq_ratio(p, -1, 2000, 1e6), 1.5)


class Order(unittest.TestCase):
    """Item 8: usable D quote, gate, usable F quote (F est < 5 is a miss), whole share, stock, cash."""
    def test_F_est_under_5_is_a_miss(self):
        data = mkdata([(T0 + 100, 'AAA', -1, {250: 99.5}, STD)])
        data['probes']['AAA-0'][5]['sizes']['250']['bp'] = bp(est=4.9, px=4.91)
        r = s.simulate_day(data, D1, ['AAA'], 250, 1, s.SCEN['central'], unlimited=True)
        self.assertEqual((r['trades'], r['misses']['no_quote'], r['misses']['gate']), (0, 1, 0))

    def test_D_whole_share_zero_fails_the_gate(self):
        data = mkdata([(T0 + 100, 'AAA', -1, {250: 300.0}, STD)])
        for k in (0, 5): data['probes']['AAA-0'][k]['sizes']['250']['bp'] = bp(300.0, 300.2, 'US_EQUITIES_OVERNIGHT')
        r = s.simulate_day(data, D1, ['AAA'], 250, 1, s.SCEN['central'], unlimited=True)
        self.assertEqual((r['misses']['gate'], r['misses']['whole_share']), (1, 0))      # sh_D = 0 -> gate = -0.56

    def test_F_whole_share(self):
        data = mkdata([(T0 + 100, 'AAA', -1, {250: 99.5}, STD)])
        data['probes']['AAA-0'][5]['sizes']['250']['jup'] = {'st': 200, 'in': 250e6, 'out': 250 / 300.0 * 1e6}
        data['probes']['AAA-0'][5]['sizes']['250']['bp'] = bp(300.0, 300.2, PRE)
        r = s.simulate_day(data, D1, ['AAA'], 250, 1, s.SCEN['central'], unlimited=True)
        self.assertEqual((r['trades'], r['misses']['whole_share']), (0, 1))

    def test_small_trigger_only_up_to_100(self):
        data = mkdata([(T0 + 100, 'AAA', -1, {250: 99.0, 500: 99.0, 1000: 99.0}, {0: 1})])
        data['triggers'][0]['small'] = True
        self.assertEqual(len(s.day_events(data, D1, {'AAA'}, 250, s.SCEN['central'])), 0)
        ev = s.day_events(data, D1, {'AAA'}, 100, s.SCEN['central'])
        self.assertEqual(len(ev), 1)
        self.assertAlmostEqual(ev[0][5]['gap'], (100.1 - 99.0) * 0.9)                    # D = F, gap x 0.90

    def test_stock_checked_at_F_time(self):
        # k = 1, R = 15 min. Trade 1 at +100 s sends the refill (lands at F1 + 900 = +1006 s). Trigger 2 at +950 s:
        # D at +951 (before landing), F at +1100 (after landing) -> the stock is there when the order fills.
        trig = [(T0 + 100, 'AAA', 1, {250: 100.5}, STD), (T0 + 950, 'AAA', 1, {250: 100.5}, {0: 1, 5: 150, 30: 151})]
        r = s.simulate_day(mkdata(trig), D1, ['AAA'], 250, 1, s.SCEN['opt'])
        self.assertEqual((r['trades'], r['misses']['stock']), (2, 0))


class Sim(unittest.TestCase):
    def test_gas(self):
        data = mkdata([(T0 + 100, 'AAA', -1, {250: 99.5}, STD)])
        r = s.simulate_day(data, D1, ['AAA'], 250, 1, s.SCEN['central'], unlimited=True)
        self.assertEqual(r['trades'], 1)
        self.assertAlmostEqual(r['net'], 1.5075377 - 0.06, places=6)

    def test_mint_on_refill(self):
        # k = 1, lot = 1.05 x 250 / 100 = 2.625. +1 at 100.5: sh = 2.4875622, gap = 100.5 - 100.1 = 0.4, trade = 0.9950249 - 0.06.
        # Tokens 0.1374 < lot -> mint 0.50 to Solana; broker cash 250 - 249.005 = 0.995 < 250 -> cash deposit 0.001.
        data = mkdata([(T0 + 100, 'AAA', 1, {250: 100.5}, STD)])
        r = s.simulate_day(data, D1, ['AAA'], 250, 1, s.SCEN['central'])
        self.assertEqual(r['trades'], 1)
        self.assertAlmostEqual(r['transfers'], 0.501)
        self.assertAlmostEqual(r['net'], 0.9950249 - 0.06 - 0.501, places=6)

    def test_cash_transfer_fee(self):
        # k = 1, -1 trade at 99.5: Solana cash 250 - 250 = 0 < q -> cash to Solana (0.50); broker shares 2.625 - 2.5126
        # = 0.112 < lot -> shares to the broker (0.001). Never both fees on one transfer (item 3).
        data = mkdata([(T0 + 100, 'AAA', -1, {250: 99.5}, STD)])
        r = s.simulate_day(data, D1, ['AAA'], 250, 1, s.SCEN['central'])
        self.assertEqual(r['trades'], 1)
        self.assertAlmostEqual(r['transfers'], 0.50 + 0.001)
        self.assertAlmostEqual(r['net'], 1.5075377 - 0.06 - 0.501, places=6)

    def test_lean_has_no_cash_equalisation(self):
        # Item 4. Lean, side -1: shares at the broker, 250 cash on Solana. The -1 trade empties Solana cash: no transfer.
        data = mkdata([(T0 + 100, 'AAA', -1, {250: 99.5}, STD)])
        r = s.simulate_day(data, D1, ['AAA'], 250, 'lean', s.SCEN['central'], {'AAA': -1})
        self.assertEqual(r['trades'], 1)
        self.assertAlmostEqual(r['transfers'], 0.0)
        self.assertAlmostEqual(r['net'], 1.5075377 - 0.06, places=6)

    def test_lean_stock_move_sends_q_cash_back(self):
        # Item 4. Lean side +1 (tokens on Solana, 250 cash at the broker). A -1 trade lacks broker shares: stock miss;
        # all stock goes to the broker (0.001) and q of cash goes the other way, to Solana (0.50).
        data = mkdata([(T0 + 100, 'AAA', -1, {250: 99.5}, STD), (T0 + 100 + 3700, 'AAA', -1, {250: 99.5}, STD)])
        r = s.simulate_day(data, D1, ['AAA'], 250, 'lean', s.SCEN['central'], {'AAA': 1})
        self.assertEqual((r['trades'], r['misses']['stock']), (1, 1))     # the second trigger trades after R = 1 h
        self.assertAlmostEqual(r['transfers'], 0.001 + 0.50)
        self.assertAlmostEqual(r['net'], 1.5075377 - 0.06 - 0.501, places=6)

    def test_lean_move_on_plus_one_is_a_mint(self):
        data = mkdata([(T0 + 100, 'AAA', 1, {250: 100.5}, STD)])
        r = s.simulate_day(data, D1, ['AAA'], 250, 'lean', s.SCEN['central'], {'AAA': -1})
        self.assertEqual(r['misses']['stock'], 1)
        self.assertAlmostEqual(r['transfers'], 0.50 + 0.001)              # shares to Solana 0.50, q cash to the broker 0.001

    def test_refill_delay(self):
        trig = [(T0 + 100, 'AAA', 1, {250: 100.5}, STD), (T0 + 1900, 'AAA', 1, {250: 100.5}, STD)]
        data = mkdata(trig)
        r = s.simulate_day(data, D1, ['AAA'], 250, 1, s.SCEN['central'])       # R = 1 h: the refill is still in flight
        self.assertEqual((r['trades'], r['misses']['stock']), (1, 1))
        r = s.simulate_day(data, D1, ['AAA'], 250, 1, s.SCEN['opt'])           # R = 15 min: it landed
        self.assertEqual((r['trades'], r['misses']['stock']), (2, 0))

    def test_inventory_cash_miss(self):
        # k = 1, n = 1: broker cash 250. A +1 trade at a price that needs more than 250 at the broker misses on cash.
        data = mkdata([(T0 + 100, 'AAA', 1, {250: 101.0}, STD)])
        data['probes']['AAA-0'][5]['sizes']['250']['bp'] = bp(est=104.0, px=104.2)
        data['probes']['AAA-0'][0]['sizes']['250']['bp'] = bp(est=100.0, px=100.2)
        data['days'][D1]['P0']['AAA'] = 90.0                     # lot 2.9167 >= sh 2.475
        r = s.simulate_day(data, D1, ['AAA'], 250, 1, s.SCEN['central'])
        # F: sh = 2.4752, fill = 104.1, need 257.67 > 250
        self.assertEqual((r['trades'], r['misses']['cash']), (0, 1))

    def test_probe_after_window_end_is_not_read(self):
        t1 = s.day_bounds(D1)[1]
        data = mkdata([(t1 - 2, 'AAA', -1, {250: 99.5}, STD)])
        r = s.simulate_day(data, D1, ['AAA'], 250, 1, s.SCEN['central'], unlimited=True)
        self.assertEqual((r['trades'], r['misses']['no_quote']), (0, 1))


class Capital(unittest.TestCase):
    def test_K(self):
        self.assertEqual(s.capital(250, 4, 'lean'), (2050.0, 1050.0))              # 2.05 x 4 x 250
        self.assertAlmostEqual(s.capital(100, 3, 1)[0], 630 + 400)                  # 2.1 x 3 x 100 + 2 x 2 x 100
        self.assertAlmostEqual(s.capital(500, 2, 3)[0], 6300 + 3000)                # 2.1 x 2 x 3 x 500 + 2 x 1 x 3 x 500
        K, stock = s.capital(500, 2, 3)
        self.assertAlmostEqual(K + stock / 3, 9300 + 2100)                          # hedged: + stock / 3

    def test_start_inventory(self):
        tok, brk, cash, lot = s.start_inventory(['A', 'B', 'C'], 100, 3, {'A': 50, 'B': 50, 'C': 50}, {})
        self.assertAlmostEqual(lot['A'], 2.1)
        self.assertAlmostEqual(tok['A'], 6.3); self.assertAlmostEqual(brk['A'], 6.3)
        self.assertEqual(cash, {'sol': 600, 'brk': 600})                            # ceil(3/2) x 3 x 100

    def test_hedge_cost(self):
        self.assertAlmostEqual(s.hedge_month(2100, s.SCEN['central']), 2100 * (0.0065 + 0.00018))   # 14.028
        self.assertAlmostEqual(s.hedge_month(2100, s.SCEN['central']), 14.028)
        self.assertAlmostEqual(s.hedge_month(2100, s.SCEN['opt']), 2100 * (0.0057 + 0.00018 - 0.0044))   # 3.108
        self.assertAlmostEqual(s.hedge_month(2100, s.SCEN['pess']), 2100 * (0.0072 + 0.00018))


class Choice(unittest.TestCase):
    """Item 6: training month = mean training-day net x 21 - 13 (hedged: minus the central hedge month); cash if <= 0."""
    def rec(self, net, q=250, k=1, n=1):
        K, stock = s.capital(q, n, k)
        return {'q': q, 'n': n, 'k': k, 'tickers': ['AAA'], 'exists': True, 'K': K, 'stock': stock, 'train_net': net,
                'n_train': 2, 'side': {}}

    def test_training_month(self):
        r = self.rec(1.0)                                            # 0.5 x 21 - 13 = -2.5
        self.assertAlmostEqual(s.train_month(r, 'unhedged'), -2.5)
        self.assertEqual(s.choose([r], 20000, 'unhedged'), (None, 0.0))
        r = self.rec(2.0)                                            # 1.0 x 21 - 13 = 8
        self.assertAlmostEqual(s.train_month(r, 'unhedged'), 8.0)
        self.assertIs(s.choose([r], 20000, 'unhedged')[0], r)
        # hedged: stock 2.1 x 250 = 525, hedge 525 x 0.00668 = 3.507 -> 4.493 > 0; K = 1,025 + 175
        self.assertAlmostEqual(s.train_month(r, 'hedged'), 8.0 - 3.507)
        self.assertEqual(s.choose([r], 1200, 'hedged')[1], 1200.0)
        self.assertEqual(s.choose([r], 1199, 'hedged'), (None, 0.0))

    def test_not_existing_recipe_is_never_chosen(self):
        r = dict(self.rec(100.0), tickers=[], exists=False)
        self.assertEqual(s.choose([r], 20000, 'unhedged'), (None, 0.0))

    def test_ties_go_to_smaller_K(self):
        a, b = self.rec(2.0, k=3), self.rec(2.0, k=1)
        self.assertIs(s.choose([a, b], 20000, 'unhedged')[0], b)


class Guards(unittest.TestCase):
    def test_empty_test_days(self):
        trig = []
        for day in (D1, D2):
            t0 = s.day_bounds(day)[0]
            trig += [(t0 + 3600 * h, 'AAA', -1, {250: 99.0, 500: 99.1, 1000: 99.2}, STD) for h in (1, 3, 5)]
        res = s.run(mkdata(trig), [D1, D2], [])
        self.assertEqual(res['test_days'], [])
        self.assertEqual(len(res['curve']), 18)
        chosen = [c for c in res['curve'] if c['recipe']]
        self.assertTrue(chosen)
        self.assertTrue(all(c['month_central'] is None and c['test_trades_per_day'] == [] for c in chosen))

    def test_rows_parsed_without_key_order(self):
        import gzip, json, tempfile
        here = os.path.dirname(os.path.abspath(__file__))
        with tempfile.TemporaryDirectory(dir=here) as tmp:
            with open(os.path.join(tmp, 'universe.json'), 'w') as fh:
                json.dump({'tickers': [{'ticker': 'AAA', 'decimals': 6, 'mint': 'm'}]}, fh)
            t0 = s.day_bounds(D1)[0]
            with gzip.open(os.path.join(tmp, 'snaps-2026-12-16.jsonl.gz'), 'wt') as f:
                for i in range(0, 86400 - 3600, 600):
                    f.write(json.dumps({'p': {'AAA': [100.0, 99.0 + i / 1e5, None, 1.0, 0, 0]}, 't': t0 + i}) + '\n')
            with gzip.open(os.path.join(tmp, 'snaps-2026-12-17.jsonl.gz'), 'wt') as f:
                for i in range(0, 3600, 600):
                    f.write(json.dumps({'p': {'AAA': [100.0, 98.0, None, 1.0, 0, 0]}, 't': t0 + 82800 + i}) + '\n')
            data = s.load_data(tmp, [D1])
        self.assertEqual(data['days'][D1]['P0'], {'AAA': 99.0})
        self.assertLessEqual(data['days'][D1]['max_gap'], 600)

    def test_small_trigger_reads_its_sprobe(self):
        """gap_live.py writes the one probe of a small trigger to sprobes-* with k = 5 and sizes 25, 50, 100. The reader must
        find it: it is the D and the F quote of that trigger (found 2026-12-20, before the first forward day)."""
        import gzip, json, tempfile
        here = os.path.dirname(os.path.abspath(__file__))
        t0 = s.day_bounds(D1)[0]
        sizes = {}
        for q in (25, 50, 100):
            sh = q / 99.0
            sizes[str(q)] = {'jup': {'st': 200, 'in': q * 1e6, 'out': sh * 1e6}, 'shares': sh, 'bp': bp()}
        with tempfile.TemporaryDirectory(dir=here) as tmp:
            with open(os.path.join(tmp, 'universe.json'), 'w') as fh:
                json.dump({'tickers': [{'ticker': 'AAA', 'decimals': 6, 'mint': 'm'}]}, fh)
            with gzip.open(os.path.join(tmp, 'snaps-2026-12-16.jsonl.gz'), 'wt') as f:
                f.write(json.dumps({'p': {'AAA': [100.0, 99.0, None, 1.0, 0, 0]}, 't': t0 + 60}) + '\n')
            with gzip.open(os.path.join(tmp, 'striggers-2026-12-16.jsonl.gz'), 'wt') as f:
                f.write(json.dumps({'t': t0 + 3600, 'id': 'AAA-1s', 'ticker': 'AAA', 'e1': 0.001, 'e1s': 0.004, 'dir': -1, 'price': {}}) + '\n')
            h0 = s.data_hash(tmp, [D1])
            with gzip.open(os.path.join(tmp, 'sprobes-2026-12-16.jsonl.gz'), 'wt') as f:
                f.write(json.dumps({'t': t0 + 3605, 'k': 5, 'id': 'AAA-1s', 'ticker': 'AAA', 'dir': -1, 'mult': 1.0, 'sizes': sizes}) + '\n')
            data = s.load_data(tmp, [D1])
            self.assertNotEqual(s.data_hash(tmp, [D1]), h0)          # the hash covers the sprobes files
        ev = s.day_events(data, D1, {'AAA'}, 50, s.SCEN['central'])
        self.assertEqual(len(ev), 1)
        te, tt, tk, d, dl, fl = ev[0]
        self.assertIsInstance(dl, dict); self.assertIsInstance(fl, dict)
        self.assertEqual((fl['mark'], te), ('M', t0 + 3605))
        self.assertAlmostEqual(fl['gap'], (100.1 - 99.0) * 0.9)      # fill = est + 0.5 x (px - est) = 100.1; small keeps 0.90
        self.assertEqual(s.day_events(data, D1, {'AAA'}, 250, s.SCEN['central']), [])   # read only for q <= 100


# SYNTHETIC rows (make_fixtures.py, fixed seed). No market data. The numbers below say nothing about a real market.
DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures')
SYN_DAY = '2026-01-06'


class SyntheticDay(unittest.TestCase):
    """The whole path from recorder files to a day net: reader, day window, gate, fill, whole shares, gas."""

    @staticmethod
    def by_hand(q):
        """The gate passes of the day from the raw rows, with the formulas of the pre-registration (section 2) and no function of
        seat1_curve: f = 0.5, gas 0.06, gate 0.50 for k = 1, decision on probe k = 0, fill on probe k = 5."""
        import gzip, json
        rows = {}
        for kind in ('triggers', 'probes'):
            rows[kind] = []
            for day in ('2026-01-06', '2026-01-07'):
                with gzip.open(os.path.join(DATA, f'{kind}-{day}.jsonl.gz'), 'rt') as fh:
                    rows[kind] += [json.loads(line) for line in fh]
        end = 1767747600                                                      # 2026-01-07 01:00 UTC
        probes = {(r['id'], r['k']): r for r in rows['probes'] if r['t'] < end}

        def value(r):
            z = r and r['sizes'][str(q)]
            if not z or z['jup']['st'] != 200 or not z['bp']['est']: return None
            token, usdc = (z['jup']['out'], z['jup']['in']) if r['dir'] < 0 else (z['jup']['in'], z['jup']['out'])
            price = usdc / token
            shares = q / price if z['bp']['session'] == 'US_EQUITIES_REGULAR' else int(q / price)
            fill = (float(z['bp']['est']) + float(z['bp']['px'])) / 2
            return shares * (price - fill) * r['dir'] - 0.06
        out = []
        for t in sorted(rows['triggers'], key=lambda r: r['t']):
            d, f = value(probes.get((t['id'], 0))), value(probes.get((t['id'], 5)))
            if d is not None and d - 0.50 > 0: out.append((d - 0.50, f))
        return out

    def test_the_files_are_the_output_of_the_generator(self):
        import gzip, json
        import make_fixtures as m
        files, universe = m.build()
        self.assertEqual(sorted(files) + ['universe.json'], sorted(n for n in os.listdir(DATA) if n != 'README.md'))
        for name, rows in files.items():
            with gzip.open(os.path.join(DATA, name), 'rt') as fh:
                self.assertEqual([json.loads(line) for line in fh], json.loads(json.dumps(rows)), name)
        with open(os.path.join(DATA, 'universe.json')) as fh:
            self.assertEqual(json.load(fh), universe)

    def test_gate_passes_and_fills_match_the_hand_formula(self):
        data = s.load_data(DATA, [SYN_DAY])
        self.assertTrue(s.usable_day(data, SYN_DAY))
        got = [(s.gate_value(dl, 1), fl['sh'] * fl['gap'] - s.GAS if isinstance(fl, dict) else None)
               for _, _, _, _, dl, fl in s.day_events(data, SYN_DAY, {'SYN'}, 1000, s.SCEN['central'])
               if isinstance(dl, dict) and s.gate_value(dl, 1) > 0]
        want = self.by_hand(1000)
        self.assertEqual((len(got), len(want)), (15, 15))
        for (g, f), (wg, wf) in zip(got, want):
            self.assertAlmostEqual(g, wg, places=6)
            if wf is None: self.assertIsNone(f)
            else: self.assertAlmostEqual(f, wf, places=6)
        self.assertEqual(sum(f is None for _, f in got), 2)                   # no quote; and a fill after the end of the day

    def test_day_net_q1000(self):
        """Pinned on the synthetic day. The first number is also the sum of the hand formula."""
        data = s.load_data(DATA, [SYN_DAY])
        r = s.simulate_day(data, SYN_DAY, ['SYN'], 1000, 1, s.SCEN['central'], unlimited=True)
        self.assertAlmostEqual(r['net'], sum(f for _, f in self.by_hand(1000) if f is not None), places=6)
        self.assertAlmostEqual(r['net'], 14.876016, delta=1e-4)
        self.assertEqual((r['trades'], r['misses']['gate'], r['misses']['no_quote']), (13, 39, 8))
        r = s.simulate_day(data, SYN_DAY, ['SYN'], 1000, 1, s.SCEN['central'])  # with one lot on each side and paid refills
        self.assertAlmostEqual(r['net'], 5.751632, delta=1e-4)
        self.assertEqual((r['trades'], r['misses']['stock']), (10, 3))


class Truncation(unittest.TestCase):
    def test_curve_frozen_for_D_ignores_data_from_D(self):
        trig = []
        for day in (D1, D2, D3):
            t0, t1 = s.day_bounds(day)
            trig += [(t0 + 3600, 'AAA', -1, {250: 99.5, 500: 99.6, 1000: 99.7}, STD),
                     (t0 + 9000, 'AAA', 1, {250: 100.6, 500: 100.5, 1000: 100.45}, STD),
                     (t0 + 20000, 'BBB', -1, {250: 99.4, 500: 99.5, 1000: 99.6}, STD),
                     (t1 - 3, 'BBB', -1, {250: 98.0, 500: 98.0, 1000: 98.0}, STD)]   # its fill probe lands in the next day
        data = mkdata(trig)
        cut = s.day_bounds(D3)[0]
        full = s.fit(data, [D1, D2])
        trunc = s.fit(s.truncate(data, cut), [D1, D2])
        self.assertEqual([(r['tickers'], round(r['train_net'], 9)) for r in full],
                         [(r['tickers'], round(r['train_net'], 9)) for r in trunc])
        self.assertTrue(any(r['tickers'] for r in full))
        for C in s.C_GRID:
            for arm in ('unhedged', 'hedged'):
                a, b = s.choose(full, C, arm), s.choose(trunc, C, arm)
                self.assertEqual((a[0] or {}).get('q'), (b[0] or {}).get('q'))
                self.assertEqual(a[1], b[1])


class Amendment2(unittest.TestCase):
    def test_small_size_cap(self):
        # thin pool, invented prices: buy at 100.0 for 250 USD and 160.0 for 500 USD. The line prices 25 USD at 46, far
        # under any price of the pool. Amendment 2: at most 20 bps better than the 250 USD quote.
        pts = [(250, 100.0), (500, 160.0)]
        a, b = s.fit_line(pts, -1)
        self.assertAlmostEqual(a + b * 25, 46.0)
        self.assertAlmostEqual(s.bound_extrapolation(46.0, pts, -1, 25), 100.0 * 0.998)
        self.assertAlmostEqual(s.bound_extrapolation(100.5, pts, -1, 25), 100.5)          # a worse line value stays
        self.assertAlmostEqual(s.bound_extrapolation(110.0, [(250, 100.0), (500, 99.0)], 1, 50), 100.0 * 1.002)   # sell side

    def test_large_size_last_segment(self):
        pts = [(250, 100.0), (500, 100.1), (750, 100.2), (1000, 100.6)]                   # buy: the last segment is steeper
        self.assertAlmostEqual(s.bound_extrapolation(100.9, pts, -1, 2000), 100.6 + 0.0016 * 1000)
        self.assertAlmostEqual(s.bound_extrapolation(103.0, pts, -1, 2000), 103.0)       # a worse line value stays
        self.assertAlmostEqual(s.bound_extrapolation(100.3, pts, -1, 750), 100.3)        # inside the recorded range: no bound


class Amendment4(unittest.TestCase):
    """The points of the two-model review of 2026-12-20 that touch this tool (prereg Amendment 4)."""
    def test_the_pessimistic_cq_is_the_low_one_below_the_recorded_sizes(self):
        # Line through 250 -> 100.0, 500 -> 100.1, 1,000 -> 100.3 (a buy): line(2,000) - line(1,000) = +0.4 (worse),
        # line(50) - line(250) = -0.08 (better). A larger c_q is worse above 1,000 and better below 250.
        ratios = [0.2, 0.6, 1.0, 1.4, 1.8]
        data = mkdata([(T0 + 100 * (i + 1), 'AAA', -1, {250: 100.0, 500: 100.1, 1000: 100.3}, STD) for i in range(5)])
        for i, r in enumerate(ratios):
            z = data['probes'][f'AAA-{i}'][5]['sizes']
            for q, px in ((2000, 100.3 + r * 0.4), (50, 100.0 - r * 0.08)):
                z[str(q)] = {'jup': {'st': 200, 'in': q * 1e6, 'out': q / px * 1e6}, 'bp': None}
        cq = s.estimate_cq(data, [D1])
        self.assertEqual((cq['count'][2000], cq['count'][50]), (5, 5))
        self.assertAlmostEqual(cq['central'][2000], 1.0); self.assertAlmostEqual(cq['central'][50], 1.0)
        self.assertAlmostEqual(cq['pess'][2000], 1.8); self.assertAlmostEqual(cq['opt'][2000], 0.2)
        self.assertAlmostEqual(cq['pess'][50], 0.2); self.assertAlmostEqual(cq['opt'][50], 1.8)

    def test_broker_quote_takes_the_nearest_size_that_the_probe_holds(self):
        small = {'sizes': {'25': {'bp': bp(est=70.0, px=70.2)}, '50': {'bp': None}, '100': {'bp': bp(est=71.0, px=71.2)}}}
        self.assertEqual(s.broker_quote(small, 50)['est'], '70.0')            # 25 is nearer than 100
        self.assertEqual(s.broker_quote(small, 100)['est'], '71.0')
        self.assertIsNone(s.broker_quote({'sizes': {'50': {'bp': None}}}, 50))
        reg = probe(0, 0, 'x', -1, {250: 100.0, 1000: 100.3})
        self.assertEqual(s.broker_quote(reg, 2000)['est'], '100.0')           # as before on a probe of 250 to 1,000

    def test_a_live_or_damaged_recorder_file_is_read_to_its_last_complete_row(self):
        import gzip, io, json, tempfile
        def member(o):
            b = io.BytesIO()
            with gzip.GzipFile(fileobj=b, mode='wb') as g: g.write((json.dumps(o) + '\n').encode())
            return b.getvalue()
        a, b, c = (member({'n': i, 'pad': 'x' * 40}) for i in (1, 2, 3))
        with tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, 'x.jsonl.gz')
            for body, want, damaged in ((a + c + b[:len(b) // 2], [1, 3], 0),          # the recorder is inside a write
                                        (a + b[:len(b) // 2] + c, [1, 3], 1),          # the recorder was killed inside a write
                                        (a + b + c, [1, 2, 3], 0)):
                with open(p, 'wb') as fh: fh.write(body)
                notes = []
                self.assertEqual([r['n'] for r in s._rows(p, notes)], want)
                self.assertEqual(len(notes), damaged)


if __name__ == '__main__':
    unittest.main(verbosity=1)
