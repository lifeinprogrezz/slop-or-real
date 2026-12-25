"""Seat 1 capital curve: the daily forward step (internal: 2026-12-19-seat1-curve-prereg.md section 5 and Amendment 3).
Paper only, stdlib only, no network. It adds no recipe and no trial: it runs seat1_curve.py day by day.
  python3 -I seat1_forward.py freeze DATA --day 2026-12-18 --out DIR            # fit on the market days up to the day, no test day
  python3 -I seat1_forward.py pending FROZEN_DIR                                 # closed market days with no curve-<day>.json, in order
  python3 -I seat1_forward.py step DATA --day 2026-12-21 --frozen FROZEN_DIR --out DIR [--code ID]
step, at the close of market day D: (a) scores the curves frozen on the two market days before D on their test days up to D,
(b) refits the curve on all market days up to D. It writes curve-<D>.json, score-<D>.json and <D>.md in DIR.
No row at or after the close of D (D+1 01:00 UTC) is read: the loader cuts there, so a late run gives the same files.
DIR inside the repo also needs --write (code/check/writeguard.py). The host wrapper is seat1_forward.sh."""
import datetime, hashlib, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import seat1_curve as s

FIRST_DAY = '2026-12-16'                   # first complete market day of the recorder
FREEZE_FIRST = '2026-12-18'                # first frozen curve (Amendment 3 item 1)
FIRST_NEW = '2026-12-21'                   # first forward day; c_q is estimated on the days from here (Amendment 1 item 9)
# No US session: dropped like a weekend (Amendment 3 item 5; Amendment 4 item 7 adds the two of early 2027).
# The list ends on 2027-02-28: extend it before a step runs for a later day.
HOLIDAYS = {'2026-12-25', '2027-01-01', '2027-01-18', '2027-02-15'}
CALENDAR_END = '2027-02-28'
HALF_DAYS = {'2026-12-24'}                  # kept, and flagged in the table (Amendments 3 and 4)
CLOSE_MARGIN_S = 300                       # a step runs 5 minutes or more after the close of its day
MIN_TRADES = 10                            # verdict rule of section 5
KINDS = ('triggers', 'striggers', 'probes', 'sprobes', 'snaps')


# ---------------- calendar ----------------
def market_days(first, last):
    d, end, out = datetime.date.fromisoformat(first), datetime.date.fromisoformat(last), []
    while d <= end:
        if d.weekday() < 5 and d.isoformat() not in HOLIDAYS:
            out.append(d.isoformat())
        d += datetime.timedelta(days=1)
    return out


def windows(day, days):
    """[(P, test days)] for the frozen curves that `day` scores: the curve of the usable market day before (one test day so
    far) and the one before that (its two test days: the verdict). `days` = the usable market days up to `day`."""
    i = days.index(day)
    out = []
    if i >= 1 and days[i - 1] >= FREEZE_FIRST:
        out.append((days[i - 1], [day]))
    if i >= 2 and days[i - 2] >= FREEZE_FIRST:
        out.append((days[i - 2], [days[i - 1], day]))
    return out


def pending(frozen_dir, now):
    """Market days from FIRST_NEW whose close passed CLOSE_MARGIN_S ago and that have no curve-<day>.json, oldest first."""
    last = time.strftime('%Y-%m-%d', time.gmtime(now))
    return [d for d in market_days(FIRST_NEW, last)
            if s.day_bounds(d)[1] + CLOSE_MARGIN_S <= now and not os.path.exists(os.path.join(frozen_dir, f'curve-{d}.json'))]


# ---------------- verdict arithmetic (Amendment 3 items 2 to 4) ----------------
def verdict(runs, server, hedge_month, n_days=None):
    """runs: the central simulate_day result of each test day of the frozen choice (None = the choice is cash).
    net = sum of the day nets - (days / 21) x (server + hedge month). Without the best ticker: net minus the summed trade nets
    of the ticker with the highest sum. passes: None until both test days are in; then net > 0, trades >= 10 and
    net without the best ticker > 0."""
    if runs is None:
        return {'days': n_days, 'net_days': 0.0, 'window_cost': 0.0, 'net': 0.0, 'trades': 0, 'best_ticker': None,
                'net_without_best': 0.0, 'passes': None if n_days is not None and n_days < 2 else False}
    n = len(runs)
    by = {}
    for r in runs:
        for t, v in r['by_ticker'].items():
            by[t] = by.get(t, 0.0) + sum(v)
    best = min(by, key=lambda t: (-by[t], t)) if by else None
    net_days = sum(r['net'] for r in runs)
    cost = n / s.DAYS_A_MONTH * (server + hedge_month)
    net = net_days - cost
    trades = sum(r['trades'] for r in runs)
    wo = net - (by[best] if best else 0.0)
    return {'days': n, 'net_days': net_days, 'window_cost': cost, 'net': net, 'trades': trades, 'best_ticker': best,
            'net_without_best': wo, 'passes': (net > 0 and trades >= MIN_TRADES and wo > 0) if n >= 2 else None}


# ---------------- freeze, score, step (pure: config + data in memory) ----------------
def usable_days(data, last):
    return [d for d in market_days(FIRST_DAY, last) if s.usable_day(data, d)]


def cq_for(data, days):
    """c_q of a curve fitted on `days`: from its days at or after FIRST_NEW; None (1 everywhere) when it has none."""
    new = [d for d in days if d >= FIRST_NEW]
    return s.estimate_cq(data, new) if new else None


REC_KEYS = ('q', 'n', 'k', 'exists', 'K', 'tickers', 'train_net', 'train_trades', 'train_month')


def sides_of(recipes):
    """The inventory side and the stock value of each recipe that exists: what a score needs beyond the curve table."""
    return {f"{r['q']}-{r['n']}-{r['k']}": {'side': r['side'], 'stock': r['stock']} for r in recipes if r['exists']}


def fingerprint(curve_rows, recipe_rows, sides, cq=None):
    """What a refit must reproduce of a committed curve file (Amendment 4 item 1), rounded as the file is."""
    return json.dumps(s.rnd({'choices': [[c['C'], c['arm'], c['recipe'], c['tickers'], c['K']] for c in curve_rows],
                             'recipes': [[r[k] for k in REC_KEYS] for r in recipe_rows], 'sides': sides,
                             'cq': {sc: {str(q): v for q, v in tab.items()} for sc, tab in (cq or {}).items()}}), sort_keys=True)


def freeze(data, P):
    """The curve fitted on the usable market days up to P, with no test day."""
    days = usable_days(data, P)
    cq = cq_for(data, days)
    res = s.run(data, days, [], cq)
    res['sides'] = sides_of(s.fit(data, days, s.scenarios(cq)))
    res['frozen_at'] = P
    res['cq_count'] = cq['count'] if cq else {}
    return res


def score(data, P, test_days, frozen=None):
    """The curve frozen at P on its test days: the table of seat1_curve.run and the verdict rows per capital and arm."""
    train = usable_days(data, P)
    cq = cq_for(data, train)
    scen = s.scenarios(cq)
    res = s.run(data, train, test_days, cq)
    recipes = s.fit(data, train, scen)
    rows = []
    for C in s.C_GRID:
        for arm in ('unhedged', 'hedged'):
            r, K = s.choose(recipes, C, arm, scen)
            if r is None:
                v = verdict(None, 0.0, 0.0, n_days=len(test_days))
                rows.append(dict(v, C=C, arm=arm, recipe=None, tickers=[], K=0.0))
                continue
            runs = s.run_recipe(data, test_days, r['tickers'], r['q'], r['k'], scen['central'], r['side'])
            hedge = s.hedge_month(r['stock'], scen['central']) if arm == 'hedged' else 0.0
            v = verdict(runs, scen['central']['server'], hedge)
            rows.append(dict(v, C=C, arm=arm, recipe=[r['q'], r['n'], r['k']], tickers=r['tickers'], K=K))
    match = None
    if frozen is not None:                                    # a file frozen before Amendment 4 holds no sides
        mine = sides_of(recipes) if 'sides' in frozen else None
        match = fingerprint(res['curve'], res['recipes'], mine, res['cq']) == \
            fingerprint(frozen['curve'], frozen['recipes'], frozen.get('sides'), frozen['cq'])
    return {'frozen_at': P, 'test_days': test_days, 'frozen_match': match, 'verdict': rows, 'run': res}


def step(data, D, frozen):
    """frozen: {day: the committed curve-<day>.json}. Returns {'day', 'dropped', 'curve', 'scores'}."""
    if D > CALENDAR_END:
        sys.exit(f'refused: the holiday list ends on {CALENDAR_END}. Extend HOLIDAYS before a step for {D}.')
    before = [d for d in market_days(FREEZE_FIRST, D) if d < D]
    if before and before[-1] not in frozen:                      # also when D itself is dropped (Amendment 4 item 8)
        sys.exit(f'refused: curve-{before[-1]}.json is not committed. The steps run in day order (prereg section 5).')
    if not s.usable_day(data, D):
        return {'day': D, 'dropped': True, 'scores': [],
                'curve': {'day': D, 'dropped': True, 'max_gap_s': data['days'][D]['max_gap']}}
    days = usable_days(data, D)
    scores = []
    for P, test in windows(D, days):
        if P not in frozen or frozen[P].get('dropped'):
            sys.exit(f'refused: curve-{P}.json is not committed. The steps run in day order (prereg section 5).')
        sc = score(data, P, test, frozen[P])
        if not sc['frozen_match']:
            sys.exit(f'refused: the refit of the curve of {P} differs from the committed curve-{P}.json. Nothing is written: '
                     'a verdict is of the committed choice (prereg Amendment 4 item 1). Read both before any other step.')
        scores.append(sc)
    return {'day': D, 'dropped': False, 'curve': freeze(data, D), 'scores': scores}


# ---------------- text ----------------
def _n(x, nd=2):
    return '—' if x is None else f'{x:.{nd}f}'


def _recipe(r):
    return 'cash' if not r['recipe'] else f"{r['recipe'][0]} USD, n = {r['recipe'][1]}, k = {r['recipe'][2]}"


def render(out, code):
    D = out['day']
    L = [f'# Seat 1 forward step: market day {D}', '',
         f'Status: deterministic output of `code/stock_gap/seat1_forward.py` (pre-registration section 5 and Amendment 3), '
         f'code {code}, no model. Every money figure is an estimación from quotes: no order was sent. USD. '
         'Claude reads it and writes the reading in a later commit.', '']
    half = sorted({D, *(d for sc in out['scores'] for d in sc['test_days'])} & HALF_DAYS)
    if half:
        L += [f"Note: {', '.join(half)} is a half day of the US market. Its regular session is short, so read its trade count with care.", '']
    if out['dropped']:
        return '\n'.join(L + [f"The day is dropped: recorder gap of {out['curve']['max_gap_s']:.0f} s (limit {s.MAX_GAP_S} s). "
                              'No curve is scored and none is frozen.', ''])
    for sc in out['scores']:
        n = len(sc['test_days'])
        L += [f"## Curve frozen at {sc['frozen_at']}, test days {', '.join(sc['test_days'])} ({n} of 2)", '']
        L += ['Net of the window = sum of the central day nets − (days ÷ 21) × (server + hedge month). '
              + ('Verdict: net above 0, 10 trades or more, and net above 0 without the best ticker.' if n == 2 else
                 'One test day: no verdict yet.'), '',
              '| Capital | Arm | Recipe | Tickers | K | Trades | Net of the window | Best ticker | Net without it | Verdict |',
              '|---|---|---|---|---|---|---|---|---|---|']
        for r in sc['verdict']:
            v = '—' if r['passes'] is None else ('PASS' if r['passes'] else ('cash' if not r['recipe'] else 'FAIL'))
            L.append(f"| {r['C']:,} | {r['arm']} | {_recipe(r)} | {', '.join(r['tickers']) or '—'} | {_n(r['K'], 0)} | {r['trades']} | "
                     f"{_n(r['net'])} | {r['best_ticker'] or '—'} | {_n(r['net_without_best'])} | {v} |")
        L.append('')
    c = out['curve']
    L += [f'## Curve refitted on {len(c["train_days"])} market days up to {D} (frozen for the next two market days)', '',
          'The training month is in-sample. It is the choice rule, not a result.', '',
          f"c_q (central): {json.dumps(c['cq']['central']) if c['cq']['central'] else '1 at every size'}; "
          f"probes per size: {json.dumps(c['cq_count']) if c['cq_count'] else 'none'}.", '',
          '| Capital | Arm | Recipe | Tickers | K | Training month |', '|---|---|---|---|---|---|']
    for r in c['curve']:
        L.append(f"| {r['C']:,} | {r['arm']} | {_recipe(r)} | {', '.join(r['tickers']) or '—'} | {_n(r['K'], 0)} | {_n(r['train_month'])} |")
    return '\n'.join(L + [''])


# ---------------- files ----------------
def files_hash(ddir, last_date):
    """sha256 of the recorder files dated FIRST_DAY to last_date (complete files; the file of the next date is cut, not hashed)."""
    h = hashlib.sha256()
    d, end = datetime.date.fromisoformat(FIRST_DAY), datetime.date.fromisoformat(last_date)
    while d <= end:
        for kind in KINDS:
            p = os.path.join(ddir, f'{kind}-{d.isoformat()}.jsonl.gz')
            if os.path.exists(p):
                with open(p, 'rb') as fh:
                    h.update(os.path.basename(p).encode()); h.update(fh.read())
        d += datetime.timedelta(days=1)
    with open(os.path.join(ddir, 'universe.json'), 'rb') as fh:
        h.update(fh.read())
    return h.hexdigest()


def load(ddir, D):
    return s.load_data(ddir, market_days(FIRST_DAY, D), cut=s.day_bounds(D)[1])


def read_frozen(frozen_dir):
    out = {}
    for name in sorted(os.listdir(frozen_dir)) if os.path.isdir(frozen_dir) else []:
        if name.startswith('curve-') and name.endswith('.json'):
            with open(os.path.join(frozen_dir, name)) as fh:
                out[name[6:-5]] = json.load(fh)
    for P, c in out.items():                                  # a curve frozen before Amendment 4 has its sides in a second file
        p = os.path.join(frozen_dir, f'sides-{P}.json')
        if 'sides' not in c and os.path.exists(p):
            with open(p) as fh:
                c['sides'] = json.load(fh)['sides']
    return out


def _write(odir, name, text, write):
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'check'))
    import writeguard                          # X5-F01: a path inside the repo also needs --write
    p = writeguard.check(os.path.join(odir, name), write)
    if os.path.exists(p):
        sys.exit(f'refused: {p} exists. A forward file is written once.')
    with open(p + '.tmp', 'w') as fh:                         # whole or not at all
        fh.write(text)
    os.replace(p + '.tmp', p)


def main(argv):
    opt = lambda name, default=None: argv[argv.index(name) + 1] if name in argv else default
    now = float(opt('--now', time.time()))
    if len(argv) >= 2 and argv[0] == 'pending':
        print('\n'.join(pending(argv[1], now)))
        return 0
    if len(argv) >= 2 and argv[0] in ('freeze', 'step', 'sides') and opt('--day') and opt('--out'):
        ddir, D, odir, write = argv[1], opt('--day'), opt('--out'), '--write' in argv
        if D not in market_days(FIRST_DAY, D):
            sys.exit(f'refused: {D} is not a market day.')
        if now < s.day_bounds(D)[1] + CLOSE_MARGIN_S:
            sys.exit(f'refused: market day {D} is not closed yet.')
        data = load(ddir, D)
        meta = {'damaged_members': data.get('damaged', []), 'data_sha256': files_hash(ddir, D), 'cut_utc': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(s.day_bounds(D)[1])),
                'code': opt('--code', 'unknown')}
        dump = lambda x: json.dumps(s.rnd(dict(x, **meta)), indent=1) + '\n'
        if argv[0] == 'freeze':
            _write(odir, f'curve-{D}.json', dump(freeze(data, D)), write)
            return 0
        if argv[0] == 'sides':                                # only for a curve frozen before Amendment 4
            fr = freeze(data, D)
            com = read_frozen(opt('--frozen', odir)).get(D)
            if com is None or fingerprint(fr['curve'], fr['recipes'], None, fr['cq']) != fingerprint(com['curve'], com['recipes'], None, com['cq']):
                sys.exit(f'refused: the refit differs from the committed curve-{D}.json.')
            _write(odir, f'sides-{D}.json', dump({'frozen_at': D, 'sides': fr['sides']}), write)
            return 0
        out = step(data, D, read_frozen(opt('--frozen', odir)))
        if out['scores']:
            _write(odir, f'score-{D}.json', dump({'day': D, 'scores': out['scores']}), write)
        _write(odir, f'{D}.md', render(out, meta['code']), write)
        _write(odir, f'curve-{D}.json', dump(out['curve']), write)      # last: `pending` reads this file as "the day is done"
        return 0
    sys.exit(__doc__)


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
