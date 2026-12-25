"""Seat 1 capital curve simulator (internal: 2026-12-19-seat1-curve-prereg.md with Amendments 1 and 2). Paper only, stdlib only, no network.
  python3 -I seat1_curve.py run DATA --train 2026-12-16,2026-12-17 --test 2026-12-18 --out FILE.json [--cq FILE]
  python3 -I seat1_curve.py v0 DATA --out v0.json [--cq FILE]          # alias: train 12-16,12-17, test 12-18
  python3 -I seat1_curve.py cq DATA --days D1,D2,... --out FILE.json      # Amendment 1 item 9: c_q from probes that hold q
--out with a path inside the repo also needs --write (code/check/writeguard.py).
--cq FILE: {"central": {"2000": 1.1, ...}, "pess": {...}, "opt": {...}} or one flat {"2000": 1.1} for all scenarios.
Pure core: simulate_day / fit / run take a config and an in-memory data dict. load_data is the only reader."""
import calendar, collections, glob, gzip, hashlib, json, math, os, sys, time, zlib

SIZES = (250, 500, 750, 1000)              # recorded Jupiter / broker sizes (gap_live.SIZES)
GAS = 0.06                                 # USD a trade (section 2)
GATE_MINT = 0.50                           # gate term 0.50 / k
TO_SOL = 0.50                              # any transfer to Solana, shares (mint) or cash (Amendment 1 item 3)
TO_BRK = 0.001                             # any transfer to the broker (deposit)
SMALL_KEEP = 0.90                          # small trigger: one probe, gap x 0.90
SMALL_MAX_Q = 100                          # a small trigger is read only for q <= 100 (item 8)
GATE_F = 0.5
RANK_F = 0.69
RANK_GATE_K = 1                            # item 1
DAYS_A_MONTH = 21
SERVER_CHOICE = 13.0                       # item 6: the training month subtracts 13
HL_TAKER = 0.9e-4
REGULAR = 'US_EQUITIES_REGULAR'
EXCLUDED = {'GPRO'}
MIN_EST = 5.0
MAX_GAP_S = 2 * 3600

Q_GRID = (25, 50, 100, 250, 500, 1000, 2000, 4000)
N_GRID = (1, 2, 4, 8)
K_GRID = ('lean', 1, 3)
C_GRID = (50, 150, 300, 500, 1000, 2000, 5000, 10000, 20000)

SCEN = {
    'central': {'f': 0.5, 'R': 3600, 'fk': 5, 'server': 13.0, 'spread': 0.0065, 'funding': 0.0, 'cq': {}},
    'pess':    {'f': 0.69, 'R': 86400, 'fk': 30, 'server': 13.0, 'spread': 0.0072, 'funding': 0.0, 'cq': {}},
    'opt':     {'f': 0.35, 'R': 900, 'fk': 5, 'server': 5.0, 'spread': 0.0057, 'funding': 0.0044, 'cq': {}},
}
MISS_KEYS = ('gate', 'stock', 'cash', 'whole_share', 'no_quote')
EPS = 1e-9


def scenarios(cq=None):
    """SCEN with the c_q table of each scenario (item 9). cq: {scen: {q: c}} or a flat {q: c}; default 1 everywhere."""
    out = {s: dict(v) for s, v in SCEN.items()}
    if cq:
        flat = not any(k in SCEN for k in cq)
        for s in out:
            tab = cq if flat else cq.get(s, {})
            out[s]['cq'] = {int(q): float(c) for q, c in tab.items()}
    return out


# ---------------- days ----------------
def day_bounds(day):
    """Market day d = [d 01:00 UTC, d+1 01:00 UTC)."""
    t0 = calendar.timegm(time.strptime(day, '%Y-%m-%d')) + 3600
    return t0, t0 + 86400


def is_weekend(day):
    return time.strptime(day, '%Y-%m-%d').tm_wday >= 5


def max_gap(ts, t0, t1):
    """Largest hole in the recorder heartbeat inside [t0, t1), window edges included."""
    pts = [t0] + sorted(t for t in ts if t0 <= t < t1) + [t1]
    return max(b - a for a, b in zip(pts, pts[1:]))


# ---------------- one leg on one probe ----------------
def jup_ok(j):
    return bool(j) and j.get('st') == 200 and bool(j.get('in')) and bool(j.get('out'))


def jup_px(direction, q_usd, j, dec):
    """gap_live.jup_px: executable token price per share."""
    if direction > 0:
        sh = j['in'] / dec
        return sh, (j['out'] / 1e6) / sh
    sh = j['out'] / dec
    return sh, q_usd / sh


def recorded_points(probe, d, dec):
    sz = probe['sizes']
    return [(s, jup_px(d, s, sz[str(s)]['jup'], dec)[1]) for s in SIZES if sz.get(str(s)) and jup_ok(sz[str(s)].get('jup'))]


def token_price(probe, d, q, dec, cq=1.0):
    """Token price per share at q on a probe: (price, 'M'|'X') or None. dec = raw units a share (gap_live.unit).
    Recorded quote at q: M. Else the line through the recorded 250-1,000 sizes (two at least): a missing recorded size reads
    the line; an unrecorded size reads line(ref) + c_q x (line(q) - line(ref)), ref = nearest of 250-1,000 (item 9)."""
    z = probe['sizes'].get(str(q))
    if z and jup_ok(z.get('jup')):
        return jup_px(d, q, z['jup'], dec)[1], 'M'
    pts = recorded_points(probe, d, dec)
    if len(pts) < 2:
        return None
    a, b = fit_line(pts, d)
    if q in SIZES:
        px = a + b * q
    else:
        ref = min(SIZES, key=lambda s: (abs(s - q), s))
        px = (a + b * ref) + cq * b * (q - ref)
        px = bound_extrapolation(px, pts, d, q)
    return (px, 'X') if px > 0 else None


SMALL_GAIN_CAP = 0.002                     # Amendment 2: below the smallest recorded size, at most 20 bps better than its quote


def bound_extrapolation(px, pts, d, q):
    """Amendment 2. Below the smallest recorded size: never more than 20 bps better than the quote at that size (a thin pool
    gives a steep line, which would price a small trade through the mid). Above the largest recorded size: never better
    than the last segment continued (impact is convex). +1 sells (higher is better), -1 buys (lower is better)."""
    pts = sorted(pts)
    (q0, p0), (q1, p1) = pts[0], pts[-1]
    worse = min if d > 0 else max
    if q < q0:
        return worse(px, p0 * (1 + d * SMALL_GAIN_CAP))
    if q > q1:
        qp, pp = pts[-2]
        seg = (p1 - pp) / (q1 - qp)
        if (d > 0 and seg > 0) or (d < 0 and seg < 0): seg = 0.0
        return worse(px, p1 + seg * (q - q1))
    return px


def fit_line(pts, d):
    """Least squares price = a + b * size; the slope never makes a larger trade better (+1 sells: b <= 0, -1 buys: b >= 0).
    When the free slope breaks that, the constrained optimum is b = 0, a = mean."""
    n = len(pts); mx = sum(x for x, _ in pts) / n; my = sum(y for _, y in pts) / n
    sxx = sum((x - mx) ** 2 for x, _ in pts)
    b = sum((x - mx) * (y - my) for x, y in pts) / sxx if sxx > 0 else 0.0
    if (d > 0 and b > 0) or (d < 0 and b < 0):
        b = 0.0
    return my - b * mx, b


def broker_quote(probe, q):
    """The recorded broker quote at q, or at the nearest recorded size (ties to the smaller). None if none recorded."""
    sz = probe['sizes']
    z = sz.get(str(q))
    if z and z.get('bp') is not None:
        return z['bp']
    rec = [int(k) for k, v in sz.items() if v and v.get('bp') is not None]    # any size of the probe: px has no size term
    if not rec:
        return None
    s = min(rec, key=lambda s: (abs(s - q), s))
    return sz[str(s)]['bp']


def probe_session(probe, bq):
    if bq and bq.get('session'):
        return bq['session']
    for z in probe['sizes'].values():
        b = z.get('bp') or {}
        if b.get('session'):
            return b['session']
    return None


def usable(bq):
    """st 200, est and px present, avail not false, and est >= 5 USD (cent rounding, item 8)."""
    return bool(bq) and bq.get('st') == 200 and bq.get('est') is not None and bq.get('px') is not None \
        and bq.get('avail') is not False and float(bq['est']) >= MIN_EST


def leg(probe, d, q, dec, f, small=False, cq=1.0):
    """Quote of one probe: dict(sh, tp, fill, gap, gap_est, mark, est) or ('miss', 'no_quote'). sh is floored outside the
    regular session and may be 0: the whole-share test is the caller's (item 8 order)."""
    tpm = token_price(probe, d, q, dec, cq)
    if tpm is None:
        return ('miss', 'no_quote')
    bq = broker_quote(probe, q)
    if not usable(bq):
        return ('miss', 'no_quote')
    tp, mark = tpm
    sh = q / tp
    if probe_session(probe, bq) != REGULAR:
        sh = math.floor(sh + 1e-12)
    est, px = float(bq['est']), float(bq['px'])
    fill = est + f * (px - est)
    keep = SMALL_KEEP if small else 1.0
    return {'sh': sh, 'tp': tp, 'fill': fill, 'gap': d * (tp - fill) * keep, 'gap_est': d * (tp - est) * keep,
            'mark': mark, 'est': est}


def whole_share_ok(lg):
    return lg['sh'] > 0 and lg['sh'] * lg['tp'] >= 1.0


def gate_value(dl, k):
    kk = 1 if k == 'lean' else k
    return dl['sh'] * dl['gap'] - GAS - GATE_MINT / kk


# ---------------- events ----------------
def day_events(data, day, tickers, q, sc):
    """Per trigger of `tickers` in the day: (t_exec, t_trigger, ticker, d, D-leg or miss, F-leg or miss). t_exec is the F probe
    time (item 8: stock and cash are checked when the order fills). Probes at or after the window end are not read
    (truncation safety). GPRO counts as 0 (skipped). Small triggers only for q <= 100."""
    t0, t1 = data['days'][day]['t0'], data['days'][day]['t1']
    cq = sc.get('cq', {}).get(q, 1.0)
    out = []
    for tr in data['triggers']:
        if not (t0 <= tr['t'] < t1) or tr['ticker'] not in tickers or tr['ticker'] in EXCLUDED:
            continue
        small = tr.get('small', False)
        if small and q > SMALL_MAX_Q:
            continue
        pr = data['probes'].get(tr['id'], {})
        D = (pr[min(pr)] if pr else None) if small else pr.get(0)      # a small trigger has one probe (sprobes-*, k = 5)
        F = D if small else pr.get(sc['fk'])
        if D is not None and D['t'] >= t1: D = None
        if F is not None and F['t'] >= t1: F = None
        dec = 10 ** data['decimals'][tr['ticker']]
        d = tr['dir']
        dl = leg(D, d, q, dec / D.get('mult', 1.0), GATE_F, small, cq) if D else ('miss', 'no_quote')
        fl = leg(F, d, q, dec / F.get('mult', 1.0), sc['f'], small, cq) if F else ('miss', 'no_quote')
        te = F['t'] if F else (D['t'] if D else tr['t'])
        out.append((te, tr['t'], tr['ticker'], d, dl, fl))
    out.sort(key=lambda e: (e[0], e[1]))
    return out


# ---------------- inventory ----------------
def start_inventory(tickers, q, k, P0, lean_side):
    """tok/brk: shares on Solana / at the broker per ticker; cash: {'sol', 'brk'}; lot per ticker. n = tickers taken (item 2)."""
    n = len(tickers)
    lot = {t: (1.05 * q / P0[t]) if P0.get(t) else 0.0 for t in tickers}
    tok, brk = {}, {}
    cash = {'sol': 0.0, 'brk': 0.0}
    for t in tickers:
        if k == 'lean':
            if lean_side.get(t, 1) > 0:
                tok[t], brk[t] = lot[t], 0.0; cash['brk'] += q
            else:
                tok[t], brk[t] = 0.0, lot[t]; cash['sol'] += q
        else:
            tok[t], brk[t] = k * lot[t], k * lot[t]
    if k != 'lean':
        cash['sol'] = cash['brk'] = math.ceil(n / 2) * k * q
    return tok, brk, cash, lot


def capital(q, n, k):
    """(K, stock) in USD. Lean 2.05 n q; depth 2.1 n k q + 2 ceil(n/2) k q."""
    if k == 'lean':
        return 2.05 * n * q, 1.05 * n * q
    return 2.1 * n * k * q + 2 * math.ceil(n / 2) * k * q, 2.1 * n * k * q


def hedge_month(stock, sc):
    """Monthly cost of the 1:1 short at 3x: spread + taker on both sides once a month - funding."""
    return stock * (sc['spread'] + 2 * HL_TAKER - sc['funding'])


def fee(venue):
    return TO_SOL if venue == 'sol' else TO_BRK


def simulate_day(data, day, tickers, q, k, sc, lean_side=None, unlimited=False):
    """One market day from the start inventory. Returns net (USD, before server), trades, misses by cause, marks,
    per-ticker trade nets, gate passes, transfer fees, gap at est and broker slide."""
    tickers = list(tickers)
    R = sc['R']
    P0 = data['days'][day]['P0']
    tok, brk, cash, lot = start_inventory(tickers, q, k, P0, lean_side or {})
    stock_fly = {}                       # ticker -> (arrival, venue, shares)
    cash_fly = []                        # [(arrival, venue, amount)]
    misses = dict.fromkeys(MISS_KEYS, 0)
    res = {'net': 0.0, 'trades': 0, 'marks': [], 'by_ticker': collections.defaultdict(list),
           'gate_pass': collections.Counter(), 'transfers': 0.0, 'gross': 0.0, 'gap_est': 0.0, 'gas': 0.0}

    def send_stock(t, venue, sh, now):
        """Item 3: the fee is paid at send, the shares leave the source at once and land after R."""
        (brk if venue == 'sol' else tok)[t] -= sh
        stock_fly[t] = (now + R, venue, sh); res['transfers'] += fee(venue); res['net'] -= fee(venue)

    def send_cash(venue, amt, now):
        cash['brk' if venue == 'sol' else 'sol'] -= amt
        cash_fly.append((now + R, venue, amt)); res['transfers'] += fee(venue); res['net'] -= fee(venue)

    def arrivals(now):
        """Land every transfer due by `now`, in time order; the refill rules run at each landing."""
        while True:
            due = [(a, 0, t) for t, (a, _, _) in stock_fly.items() if a <= now]
            due += [(c[0], 1, i) for i, c in enumerate(cash_fly) if c[0] <= now]
            if not due:
                return
            a, kind, key = min(due)
            if kind == 0:
                _, venue, sh = stock_fly.pop(key); (tok if venue == 'sol' else brk)[key] += sh
            else:
                _, venue, amt = cash_fly.pop(key); cash[venue] += amt
            refills(a)

    def refills(now):
        """Depth recipes only (item 4: lean has neither the one-lot rule nor the cash equalisation)."""
        if k == 'lean':
            return
        for t in tickers:
            if t in stock_fly or lot[t] <= 0:
                continue
            if tok[t] < lot[t] - EPS or brk[t] < lot[t] - EPS:
                half = (tok[t] + brk[t]) / 2
                if tok[t] < brk[t]:
                    send_stock(t, 'sol', half - tok[t], now)
                else:
                    send_stock(t, 'brk', half - brk[t], now)
        if not cash_fly and (cash['sol'] < q - EPS or cash['brk'] < q - EPS):
            half = (cash['sol'] + cash['brk']) / 2
            poor = 'sol' if cash['sol'] < cash['brk'] else 'brk'
            mv = half - cash[poor]
            if mv > EPS:
                send_cash(poor, mv, now)

    for te, tt, t, d, dl, fl in day_events(data, day, set(tickers), q, sc):
        if not unlimited:
            arrivals(te)
        if not isinstance(dl, dict):                     # 1. usable D quote
            misses['no_quote'] += 1; continue
        if gate_value(dl, k) <= 0:                       # 2. gate
            misses['gate'] += 1; continue
        res['gate_pass'][(t, d)] += 1
        if not isinstance(fl, dict):                     # 3. usable F quote (est < 5 is unusable)
            misses['no_quote'] += 1; continue
        if not whole_share_ok(fl):                       # 4. whole share
            misses['whole_share'] += 1; continue
        sh = fl['sh']
        if not unlimited:
            src = tok if d > 0 else brk                  # 5. stock
            if src[t] < sh - EPS:
                misses['stock'] += 1
                if k == 'lean' and t not in stock_fly:
                    other = brk if d > 0 else tok
                    if other[t] > EPS:
                        to = 'sol' if d > 0 else 'brk'   # item 4: all the stock moves, and q of cash goes the other way
                        send_stock(t, to, other[t], te)
                        cfrom = 'brk' if to == 'brk' else 'sol'
                        cto = 'sol' if cfrom == 'brk' else 'brk'
                        amt = min(q, cash[cfrom])
                        if amt > EPS:
                            send_cash(cto, amt, te)
                continue
            need_cash, venue = (sh * fl['fill'], 'brk') if d > 0 else (sh * fl['tp'], 'sol')
            if cash[venue] < need_cash - EPS:            # 6. cash
                misses['cash'] += 1; continue
            if d > 0:
                tok[t] -= sh; brk[t] += sh; cash['brk'] -= sh * fl['fill']; cash['sol'] += sh * fl['tp']
            else:
                brk[t] -= sh; tok[t] += sh; cash['sol'] -= sh * fl['tp']; cash['brk'] += sh * fl['fill']
        net = sh * fl['gap'] - GAS
        res['net'] += net; res['gross'] += sh * fl['gap']; res['gap_est'] += sh * fl['gap_est']; res['gas'] += GAS
        res['trades'] += 1; res['marks'].append(fl['mark']); res['by_ticker'][t].append(net)
        if not unlimited:
            refills(te)
    res['misses'] = misses
    return res


# ---------------- fit (sections 3 and 4, Amendment 1) ----------------
def rank_tickers(data, train_days, q, sc_central):
    """Tickers by training net at f = 0.69, no inventory limit, gate k = 1; a ticker needs a gate pass on two training days or
    more. Also the majority direction of the k = 1 gate passes per ticker (lean start side, tie -> +1)."""
    sc = dict(sc_central, f=RANK_F)
    net = collections.defaultdict(float); days_pass = collections.defaultdict(set)
    dirs = collections.defaultdict(collections.Counter)
    for day in train_days:
        r = simulate_day(data, day, data['tickers'], q, RANK_GATE_K, sc, unlimited=True)
        for t, v in r['by_ticker'].items():
            net[t] += sum(v)
        for (t, d), c in r['gate_pass'].items():
            days_pass[t].add(day); dirs[t][d] += c
    ok = [t for t in data['tickers'] if len(days_pass[t]) >= 2 and t not in EXCLUDED]
    ok.sort(key=lambda t: (-net[t], t))
    side = {t: (1 if dirs[t][1] >= dirs[t][-1] else -1) for t in ok}
    return ok, side, dict(net)


def recipe_mark(q, marks):
    if marks:
        return 'X' if 'X' in marks else 'M'
    return 'M' if q in SIZES else 'X'


def run_recipe(data, days, tickers, q, k, sc, side):
    return [simulate_day(data, d, tickers, q, k, sc, side) for d in days]


def fit(data, train_days, scen=None):
    """96 recipes with tickers and central training net; tickers chosen per q on the training days only. A recipe with no
    qualifying ticker does not exist (item 2): it stays in the registry with exists = False."""
    scen = scen or SCEN
    recipes = []
    for q in Q_GRID:
        ranked, side, _ = rank_tickers(data, train_days, q, scen['central'])
        for n in N_GRID:
            tk = ranked[:n]
            for k in K_GRID:
                K, stock = capital(q, len(tk), k)
                rs = run_recipe(data, train_days, tk, q, k, scen['central'], side) if tk else []
                recipes.append({'q': q, 'n': n, 'k': k, 'tickers': tk, 'side': {t: side[t] for t in tk}, 'exists': bool(tk),
                                'K': K, 'stock': stock, 'train_net': sum(r['net'] for r in rs),
                                'train_trades': sum(r['trades'] for r in rs), 'n_train': len(train_days)})
    return recipes


def arm_K(r, arm):
    return r['K'] + (r['stock'] / 3 if arm == 'hedged' else 0.0)


def train_month(r, arm, scen=None):
    """Item 6: mean training-day net x 21 - 13, hedged also minus the central hedge month. None without training days."""
    if not r['n_train']:
        return None
    m = r['train_net'] / r['n_train'] * DAYS_A_MONTH - SERVER_CHOICE
    if arm == 'hedged':
        m -= hedge_month(r['stock'], (scen or SCEN)['central'])
    return m


def choose(recipes, C, arm, scen=None):
    """The existing recipe with K <= C and the highest training month; ties -> smaller K. (None, 0.0) = cash, when nothing
    fits or the best training month is 0 or less."""
    best = None
    for i, r in enumerate(recipes):
        K = arm_K(r, arm)
        m = train_month(r, arm, scen)
        if not r['exists'] or K > C + EPS or m is None:
            continue
        key = (-m, K, i)
        if best is None or key < best[0]:
            best = (key, r, K, m)
    if best is None or best[3] <= 0:
        return None, 0.0
    return best[1], best[2]


def month_from(nets, how, sc, hedge):
    if not nets:
        return None
    day = {'mean': sum(nets) / len(nets), 'min': min(nets), 'max': max(nets)}[how]
    return day * DAYS_A_MONTH - sc['server'] - hedge


def cost_split(r, arm, runs, scen):
    """Central test-day sums and their month lines: gap at est, broker slide, gas, transfer fees, hedge, server; misses."""
    rs = runs['central']; nd = len(rs)
    sums = {'gap_at_est': sum(x['gap_est'] for x in rs), 'broker_slide': sum(x['gross'] - x['gap_est'] for x in rs),
            'gas': -sum(x['gas'] for x in rs), 'transfer_fees': -sum(x['transfers'] for x in rs)}
    sums['net'] = sum(x['net'] for x in rs)
    month = {k: (v / nd * DAYS_A_MONTH if nd else None) for k, v in sums.items()}
    month['hedge'] = -hedge_month(r['stock'], scen['central']) if arm == 'hedged' else 0.0
    month['server'] = -scen['central']['server']
    month['net'] = month['net'] + month['hedge'] + month['server'] if nd else None
    mis = dict.fromkeys(MISS_KEYS, 0)
    for x in rs:
        for m in MISS_KEYS: mis[m] += x['misses'][m]
    return {'recipe': [r['q'], r['n'], r['k']], 'arm': arm, 'tickers': r['tickers'], 'test_days_usd': sums,
            'month_usd': month, 'misses': mis, 'trades': sum(x['trades'] for x in rs)}


def curve(data, recipes, test_days, scen, central_runs):
    """18 rows, the cost split of each chosen (recipe, arm), and the oracle per row (upper bound only)."""
    rows, splits, cache = [], [], {}
    for C in C_GRID:
        for arm in ('unhedged', 'hedged'):
            orc = oracle(recipes, central_runs, C, arm, scen)
            r, K = choose(recipes, C, arm, scen)
            if r is None:
                rows.append({'C': C, 'arm': arm, 'recipe': None, 'tickers': [], 'K': 0.0, 'train_month': None,
                             'month_central': 0.0, 'month_low': 0.0, 'month_high': 0.0, 'pct_month_central': 0.0,
                             'mark': None, 'test_trades_per_day': [], 'oracle': orc})
                continue
            key = (r['q'], r['n'], r['k'])
            if key not in cache:
                cache[key] = {s: run_recipe(data, test_days, r['tickers'], r['q'], r['k'], scen[s], r['side']) for s in scen}
            out = cache[key]
            hedge = (lambda s: hedge_month(r['stock'], scen[s])) if arm == 'hedged' else (lambda s: 0.0)
            nets = {s: [x['net'] for x in out[s]] for s in scen}
            mc = month_from(nets['central'], 'mean', scen['central'], hedge('central'))
            # unhedged low end: the one-sigma stock move is left out (no 60 daily closes in the data)
            ml = month_from(nets['pess'], 'min', scen['pess'], hedge('pess'))
            mh = month_from(nets['opt'], 'max', scen['opt'], hedge('opt'))
            marks = [m for x in out['central'] for m in x['marks']]
            rows.append({'C': C, 'arm': arm, 'recipe': [r['q'], r['n'], r['k']], 'tickers': r['tickers'], 'K': K,
                         'train_month': train_month(r, arm, scen), 'month_central': mc, 'month_low': ml, 'month_high': mh,
                         'pct_month_central': (mc / C * 100) if mc is not None else None,
                         'mark': recipe_mark(r['q'], marks) if test_days else None,
                         'test_trades_per_day': [x['trades'] for x in out['central']], 'oracle': orc})
            if not any(s['recipe'] == [r['q'], r['n'], r['k']] and s['arm'] == arm for s in splits):
                splits.append(cost_split(r, arm, out, scen))
    return rows, splits


def oracle(recipes, central_runs, C, arm, scen):
    """Best central test month among existing recipes with arm K <= C (unhedged: the best test_net). Upper bound only."""
    best = None
    for i, r in enumerate(recipes):
        rs = central_runs[i]
        if not r['exists'] or arm_K(r, arm) > C + EPS or not rs:
            continue
        hedge = hedge_month(r['stock'], scen['central']) if arm == 'hedged' else 0.0
        m = month_from([x['net'] for x in rs], 'mean', scen['central'], hedge)
        if best is None or (-m, arm_K(r, arm), i) < best[0]:
            best = ((-m, arm_K(r, arm), i), r, m, sum(x['net'] for x in rs))
    if best is None:
        return None
    r = best[1]
    return {'recipe': [r['q'], r['n'], r['k']], 'tickers': r['tickers'], 'K': arm_K(r, arm), 'test_net': best[3],
            'month_central': best[2]}


def run(data, train_days, test_days, cq=None):
    """Config + data -> result dict (unrounded)."""
    scen = scenarios(cq)
    train_days = [d for d in train_days if usable_day(data, d)]
    test_days = [d for d in test_days if usable_day(data, d)]
    recipes = fit(data, train_days, scen)
    out_r, central_runs = [], []
    for r in recipes:
        rs = run_recipe(data, test_days, r['tickers'], r['q'], r['k'], scen['central'], r['side']) if r['exists'] else []
        central_runs.append(rs)
        mis = dict.fromkeys(MISS_KEYS, 0)
        for x in rs:
            for m in MISS_KEYS: mis[m] += x['misses'][m]
        out_r.append({'q': r['q'], 'n': r['n'], 'k': r['k'], 'exists': r['exists'], 'K': r['K'], 'tickers': r['tickers'],
                      'train_net': r['train_net'], 'train_trades': r['train_trades'],
                      'train_month': train_month(r, 'unhedged', scen) if r['exists'] else None,
                      'test_net': sum(x['net'] for x in rs), 'test_trades': sum(x['trades'] for x in rs),
                      'test_mark': recipe_mark(r['q'], [m for x in rs for m in x['marks']]), 'test_misses': mis})
    rows, splits = curve(data, recipes, test_days, scen, central_runs)
    return {'train_days': train_days, 'test_days': test_days, 'cq': {s: scen[s]['cq'] for s in scen},
            'recipes': out_r, 'curve': rows, 'cost_split': splits}


def usable_day(data, day):
    d = data['days'].get(day)
    return bool(d) and not d['weekend'] and d['max_gap'] <= MAX_GAP_S


def rnd(x):
    if isinstance(x, float): return round(x, 4)
    if isinstance(x, dict): return {k: rnd(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)): return [rnd(v) for v in x]
    return x


# ---------------- c_q from probes that hold q (item 9) ----------------
def cq_ratio(probe, d, q, dec):
    """(quote(q) - quote(ref)) / (line(q) - line(ref)), line through 250-1,000 only; None if not measurable."""
    z = probe['sizes'].get(str(q))
    ref = min(SIZES, key=lambda s: (abs(s - q), s))
    zr = probe['sizes'].get(str(ref))
    if q in SIZES or not z or not jup_ok(z.get('jup')) or not zr or not jup_ok(zr.get('jup')):
        return None
    pts = recorded_points(probe, d, dec)
    if len(pts) < 2:
        return None
    a, b = fit_line(pts, d)
    den = b * (q - ref)
    if abs(den) < 1e-12:
        return None
    return (jup_px(d, q, z['jup'], dec)[1] - jup_px(d, ref, zr['jup'], dec)[1]) / den


def pct(v, p):
    v = sorted(v)
    return v[min(len(v) - 1, max(0, math.ceil(p * len(v)) - 1))]


def estimate_cq(data, days):
    """{'central': median, 'pess', 'opt'} per unrecorded size, over the probes of the given days. Above the recorded sizes a
    larger c_q is a worse price: pess = p90, opt = p10. Below them a larger c_q is a better price: pess = p10, opt = p90
    (Amendment 4 item 4)."""
    ratios = collections.defaultdict(list)
    for day in days:
        t0, t1 = data['days'][day]['t0'], data['days'][day]['t1']
        for tr in data['triggers']:
            if not (t0 <= tr['t'] < t1) or tr['ticker'] in EXCLUDED:
                continue
            for pr in data['probes'].get(tr['id'], {}).values():
                if pr['t'] >= t1: continue
                dec = 10 ** data['decimals'][tr['ticker']] / pr.get('mult', 1.0)
                for key in pr['sizes']:
                    q = int(key)
                    x = cq_ratio(pr, tr['dir'], q, dec)
                    if x is not None: ratios[q].append(x)
    out = {'central': {}, 'pess': {}, 'opt': {}, 'count': {}}
    for q, v in sorted(ratios.items()):
        lo, hi = (0.9, 0.1) if q < min(SIZES) else (0.1, 0.9)
        out['central'][q] = pct(v, 0.5); out['pess'][q] = pct(v, hi); out['opt'][q] = pct(v, lo); out['count'][q] = len(v)
    return out


# ---------------- reader ----------------
GZIP_MAGIC = b'\x1f\x8b\x08'


def _member(buf, pos, step=4096):
    """(data, end) of one complete gzip member at pos, or None. Fed in small pieces: no copy of the rest of the file."""
    d, out, p, mv = zlib.decompressobj(31), [], pos, memoryview(buf)
    while not d.eof:
        if p >= len(buf):
            return None
        piece = mv[p:p + step]
        try:
            out.append(d.decompress(piece))
        except zlib.error:
            return None
        p += len(piece)
    return b''.join(out), p - len(d.unused_data)


def read_members(buf):
    """(text, bytes used, damaged members skipped). The recorder appends one complete gzip member a row. A member that does
    not parse is skipped only when a good member follows it; at the end of the file it is a write in progress and is left."""
    out, pos, skipped = [], 0, 0
    while pos < len(buf):
        m = _member(buf, pos)
        if m is None:
            nxt = buf.find(GZIP_MAGIC, pos + 1)
            while nxt != -1 and _member(buf, nxt) is None:
                nxt = buf.find(GZIP_MAGIC, nxt + 1)
            if nxt == -1:
                break
            pos, skipped = nxt, skipped + 1
            continue
        out.append(m[0])
        pos = m[1]
    return b''.join(out).decode('utf-8', 'replace'), pos, skipped


def _rows(path, notes=None):
    """The rows of a recorder file, also while the recorder appends to it (Amendment 4 item 6). Each damaged member that was
    skipped adds the path to `notes`."""
    with open(path, 'rb') as fh:
        buf = fh.read()
    text, _, skipped = read_members(buf)
    if notes is not None:
        notes.extend([path] * skipped)
    for line in text.splitlines():
        try: yield json.loads(line)
        except ValueError: pass


def _files(ddir, kind, dates):
    return [p for d in dates for p in [os.path.join(ddir, f'{kind}-{d}.jsonl.gz')] if os.path.exists(p)]


def _dates(days):
    return sorted({time.strftime('%Y-%m-%d', time.gmtime(day_bounds(d)[0] + o)) for d in days for o in (0, 86399)})


def load_data(ddir, days, cut=None):
    """Read only what the days need: triggers (and striggers), their probes (and sprobes), snap times and P0. Rows are parsed as JSON (no
    dependence on key order). `cut` drops rows at or after that unix time (truncation test)."""
    with open(os.path.join(ddir, 'universe.json')) as fh:
        u = json.load(fh)
    dates = _dates(days)
    keep = lambda t: cut is None or t < cut
    notes = []
    _rows_ = lambda p: _rows(p, notes)
    trig = [dict(r, small=False) for p in _files(ddir, 'triggers', dates) for r in _rows_(p) if keep(r['t'])]
    trig += [dict(r, small=True) for p in _files(ddir, 'striggers', dates) for r in _rows_(p) if keep(r['t'])]
    ids = {r['id'] for r in trig}
    probes = collections.defaultdict(dict)
    for p in _files(ddir, 'probes', dates) + _files(ddir, 'sprobes', dates):
        for r in _rows_(p):
            if r['id'] in ids and keep(r['t']): probes[r['id']][r['k']] = r
    snap_t = []
    P0 = {d: {} for d in days}
    bounds = {d: day_bounds(d) for d in days}
    for p in _files(ddir, 'snaps', dates):
        for r in _rows_(p):
            t = r.get('t')
            if t is None or not keep(t): continue
            snap_t.append(t)
            for d, (t0, t1) in bounds.items():
                if t0 <= t < t1 and len(P0[d]) < len(u['tickers']):
                    for tk, v in (r.get('p') or {}).items():
                        if tk not in P0[d] and v and v[1]: P0[d][tk] = v[1]
    dd = {}
    for d in days:
        t0, t1 = bounds[d]
        dd[d] = {'t0': t0, 't1': t1, 'P0': P0[d], 'weekend': is_weekend(d), 'max_gap': max_gap(snap_t, t0, t1)}
    trig.sort(key=lambda r: r['t'])
    return {'tickers': [t['ticker'] for t in u['tickers']], 'decimals': {t['ticker']: t['decimals'] for t in u['tickers']},
            'triggers': trig, 'probes': dict(probes), 'days': dd, 'damaged': sorted(os.path.basename(x) for x in notes)}


def truncate(data, cut):
    """The data as a reader with everything at or after `cut` removed would see it (truncation test)."""
    probes = {}
    for i, ks in data['probes'].items():
        kept = {k: r for k, r in ks.items() if r['t'] < cut}
        if kept: probes[i] = kept
    return dict(data, triggers=[r for r in data['triggers'] if r['t'] < cut], probes=probes)


def data_hash(ddir, days):
    h = hashlib.sha256()
    for kind in ('triggers', 'striggers', 'probes', 'sprobes', 'snaps'):
        for p in _files(ddir, kind, _dates(days)):
            with open(p, 'rb') as fh:
                h.update(os.path.basename(p).encode()); h.update(fh.read())
    with open(os.path.join(ddir, 'universe.json'), 'rb') as fh:
        h.update(fh.read())
    return h.hexdigest()


def _opt(argv, name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


def main(argv):
    if len(argv) >= 2 and argv[0] in ('v0', 'run', 'cq'):
        ddir = argv[1]
        out = _opt(argv, '--out')
        t = time.time()
        if argv[0] == 'cq':
            days = [d for d in _opt(argv, '--days', '').split(',') if d]
            data = load_data(ddir, days)
            res = estimate_cq(data, [d for d in days if usable_day(data, d)])
        else:
            if argv[0] == 'v0':
                train, test = ['2026-12-16', '2026-12-17'], ['2026-12-18']
            else:
                train = [d for d in _opt(argv, '--train', '').split(',') if d]
                test = [d for d in _opt(argv, '--test', '').split(',') if d]
            cqf = _opt(argv, '--cq')
            cq = None
            if cqf:
                with open(cqf) as fh:
                    cq = json.load(fh)
            data = load_data(ddir, sorted(set(train + test)))
            res = run(data, train, test, cq)
            info = {d: {'max_gap_s': round(v['max_gap'], 1), 'P0': len(v['P0'])} for d, v in data['days'].items()}
            print(json.dumps({'runtime_s': round(time.time() - t, 1), 'triggers': len(data['triggers']), 'days': info,
                              'data_sha256': data_hash(ddir, train + test)}), file=sys.stderr)
        s = json.dumps(rnd(res), indent=1)
        if out:
            sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'check'))
            import writeguard                      # X5-F01: a path inside the repo also needs --write
            out = writeguard.check(out, '--write' in argv)
            with open(out, 'w') as fh:
                fh.write(s + '\n')
        else:
            print(s)
        return 0
    sys.exit(__doc__)


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
