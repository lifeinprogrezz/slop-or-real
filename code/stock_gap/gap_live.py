"""D141 part A: a 48 h live paper screen of the stock gap-arbitrage seats 1 and 4.
Pre-registration: internal: 2026-12-16-gap-live-prereg.md. Keyless, stdlib only. Runs as a user service.
  python3 -I gap_live.py universe STATE.json OUT_DIR       # build the ticker list once (Backpack mints with a Hyperliquid HIP-3 perp)
  python3 -I gap_live.py record OUT_DIR                    # loop: prices each ~6 s, executable probes on a trigger
  python3 -I gap_live.py score OUT_DIR START_UTC END_UTC   # verdict table (markdown) to stdout
Writes only under OUT_DIR (outside the repo): universe.json and gzip JSONL per UTC day."""
import collections, glob, gzip, json, math, os, sys, threading, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
JUP_PRICE = 'https://lite-api.jup.ag/price/v3?ids='
JUP_QUOTE = 'https://lite-api.jup.ag/swap/v1/quote?'
HL = 'https://api.hyperliquid.xyz/info'
BP_QUOTE = 'https://api.backpack.exchange/api/v1/stockIndicativeQuote?'
SIZES = (250, 500, 750, 1000)        # USD a trade; total deposit = 2 x size (half on each side)
FLAG = 0.004                         # stage 1: |gap| of the Jupiter Price v3 mid that asks for an executable check
UNIT_ERR = 0.20                      # |gap| above this is a unit error (split, multiplier), never checked
CHECK_Q = 250                        # stage 2: one Jupiter quote at this size; trigger if the executable edge >= EDGE
EDGE = 0.0025
# Curve study extension (2026-12-19, internal: 2026-12-19-seat1-curve-plan.md). Not part of the judged D141 windows.
EXTRA_SIZES = (50, 100, 2000, 4000)  # quoted on the k = 5 probe of a trigger, after SIZES, so the SIZES quotes keep their timing
SMALL_Q = 50                         # a failed check with a mid gap >= FLAG gets one more quote at this size (at most once a ticker in TRIG_COOL)
SMALL_SIZES = (25, 50, 100)          # sizes of the one probe (k = 5) of a small trigger; files striggers-* and sprobes-*
CHECK_COOL = 60                      # a ticker is not checked again within 60 s of a failed check
TRIG_COOL = 300                      # nor within 300 s of a trigger (one trade an episode)
FOLLOW = (0, 5, 30)                  # probe times after the trigger, seconds (scored latencies 5 and 30 s)
EXIT_EDGE = -0.001                   # seat 4 exit: the executable edge of the closing trade at CHECK_Q is >= -10 bps, or MAX_HOLD
EXIT_EVERY = 60
MAX_HOLD = 7200
LOOP_S = 6
GAS_USD = 0.05                       # two Solana transactions, upper bound (estimate)
MINT_USD = 0.50                      # Backpack withdrawal = mint, paid when the seat 1 trade sells tokens (claim, docs digest)
INFRA_MONTH = 13.0                   # setup A top, (estimate)
HL_TAKER = {'growth': 0.9e-4, 'std': 4.5e-4}


def out_ok(path):
    if os.path.exists(os.path.join(ROOT, '.git')) and os.path.realpath(path).startswith(ROOT + os.sep):
        sys.exit(f'refused: {path} is inside the repo')


class Bucket:
    """Average rate limit per API (calls a second), shared by threads."""
    def __init__(self, rate):
        self.gap = 1.0 / rate; self.next = 0.0; self.lock = threading.Lock()

    def wait(self):
        with self.lock:
            now = time.time(); t = max(now, self.next); self.next = t + self.gap
        if t > now: time.sleep(t - now)


B_JUP, B_BP, B_HL = Bucket(1.2), Bucket(2.0), Bucket(4.0)   # Backpack allows 2,000 calls/min an IP (part C)


def http(url, data=None, bucket=None, tries=3):
    err = None
    for i in range(tries):
        if bucket: bucket.wait()
        try:
            req = urllib.request.Request(url, data=json.dumps(data).encode() if data is not None else None,
                                         headers={'User-Agent': 'research-client', 'Content-Type': 'application/json'})
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            err = (e.code, e.read()[:300].decode('utf-8', 'replace'))
            if e.code not in (429, 500, 502, 503, 504): return err
        except Exception as e:
            err = (0, repr(e)[:300])
        time.sleep(3 * (i + 1))
    return err


_wlock = threading.Lock()


def write(out, kind, row):
    day = time.strftime('%Y-%m-%d', time.gmtime())
    with _wlock, gzip.open(os.path.join(out, f'{kind}-{day}.jsonl.gz'), 'at') as f:
        f.write(json.dumps(row, separators=(',', ':')) + '\n')


# ---------------- pure functions (tested in test_gap_live.py) ----------------
def book_fill(levels, shares):
    """Average price to fill `shares` against book levels [(px, sz), ...] best first; None if the book is too thin."""
    left, cost = shares, 0.0
    for px, sz in levels:
        take = min(left, sz); cost += take * px; left -= take
        if left <= 1e-12: return cost / shares
    return None


def gap(token_usd, ref):
    """Token price per UI unit against a reference per share. Token-2022 scaled UI: one UI unit = one share, one raw unit
    (10**-decimals) = `mult` shares (checked 2026-12-15 on COST, mult 1.02, and SNDK, mult 8 after its split)."""
    if not token_usd or not ref: return None
    return token_usd / ref - 1


def unit(decimals, mult):
    """Raw token units per share."""
    return 10 ** decimals / mult


def seat1_net(direction, shares, tok_px, broker_px):
    """Seat 1 with inventory on both sides, per-share prices. direction +1: pool rich -> sell `shares` tokens on chain at tok_px,
    buy the shares at the broker at broker_px (Backpack estimatedPrice, side Bid); the mint to refill tokens costs MINT_USD.
    -1: pool cheap -> buy tokens at tok_px, sell the shares at the broker (side Ask)."""
    if direction > 0:
        return shares * (tok_px - broker_px) - GAS_USD - MINT_USD
    return shares * (broker_px - tok_px) - GAS_USD


def seat4_leg(direction, shares, tok_px, perp_px, fee):
    """One leg of seat 4 against the perp, per-share prices. +1 sells tokens and buys the perp; -1 buys tokens and sells the perp."""
    if direction > 0:
        return shares * (tok_px - perp_px * (1 + fee)) - GAS_USD / 2
    return shares * (perp_px * (1 - fee) - tok_px) - GAS_USD / 2


def jup_px(direction, q_usd, j, dec):
    """Executable token price per share from a Jupiter quote: +1 sold tokens (in = token raw, out = USDC raw), -1 bought tokens."""
    if direction > 0:
        sh = j['in'] / dec
        return sh, (j['out'] / 1e6) / sh
    sh = j['out'] / dec
    return sh, q_usd / sh


def verdict(nets_by_ticker, hours):
    """nets_by_ticker: {ticker: [net, ...]}. Pass: >= 10 trades, sum - infra > 0, > 0 without the best trade, > 0 without the best ticker."""
    allv = [x for v in nets_by_ticker.values() for x in v]
    infra = INFRA_MONTH * hours / (30 * 24)
    s = sum(allv) - infra
    wo_best = s - (max(allv) if allv else 0.0)
    tick = {k: sum(v) for k, v in nets_by_ticker.items()}
    wo_tick = s - (max(tick.values()) if tick else 0.0)
    return {'n': len(allv), 'sum': s, 'wo_best': wo_best, 'wo_ticker': wo_tick,
            'pass': len(allv) >= 10 and s > 0 and wo_best > 0 and wo_tick > 0}


# ---------------- universe ----------------
def hl_perps():
    st, dexes = http(HL, {'type': 'perpDexs'}, B_HL)
    names = [d['name'] for d in dexes if d] if st == 200 else []
    perps = {}
    for dx in names:
        st, mids = http(HL, {'type': 'allMids', 'dex': dx}, B_HL)
        if st != 200: continue
        for coin in mids:
            perps.setdefault(coin.split(':', 1)[1], []).append(coin)
    return names, perps


def cmd_universe(state_path, out):
    out_ok(out); os.makedirs(out, exist_ok=True)
    assets = json.load(open(state_path))['assets']           # mint -> 'TICKER.US' (Backpack issuer)
    names, perps = hl_perps()
    cand = {m: s[:-3] for m, s in assets.items() if s.endswith('.US') and s[:-3] in perps}
    keep = []
    mints = sorted(cand)
    for i in range(0, len(mints), 50):
        st, px = http(JUP_PRICE + ','.join(mints[i:i + 50]), bucket=B_JUP)
        if st != 200: continue
        for m, v in px.items():
            if v and v.get('stockData') and (v.get('liquidity') or 0) >= 20000:
                keep.append({'mint': m, 'ticker': cand[m], 'decimals': v['decimals'], 'perps': sorted(perps[cand[m]], key=lambda c: (not c.startswith('xyz:'), c)),   # xyz first: deepest books
                             'liq': v['liquidity']})
    u = {'built': time.time(), 'dexes': names, 'tickers': sorted(keep, key=lambda r: -r['liq'])}
    json.dump(u, open(os.path.join(out, 'universe.json'), 'w'), indent=1)
    print(f"{len(keep)} tickers kept of {len(cand)} with a perp ({len(assets)} Backpack assets)")


# ---------------- record ----------------
def jup_quote(inp, outp, amount):
    q = urllib.parse.urlencode({'inputMint': inp, 'outputMint': outp, 'amount': str(int(amount)), 'slippageBps': 100,
                                'restrictIntermediateTokens': 'true'})
    st, b = http(JUP_QUOTE + q, bucket=B_JUP)
    if st != 200 or not isinstance(b, dict) or 'outAmount' not in b: return {'st': st, 'err': str(b)[:200]}
    return {'st': 200, 'in': int(b['inAmount']), 'out': int(b['outAmount']), 'impact': b.get('priceImpactPct'),
            'route': [r['swapInfo'].get('label') for r in b.get('routePlan', [])]}


def bp_quote(ticker, side, shares):
    q = urllib.parse.urlencode({'symbol': ticker, 'side': side, 'quantity': f'{shares:.6f}'.rstrip('0').rstrip('.')})
    st, b = http(BP_QUOTE + q, bucket=B_BP)
    if st != 200 or not isinstance(b, dict): return {'st': st, 'err': str(b)[:200]}
    return {'st': 200, 'est': b.get('estimatedPrice'), 'px': b.get('price'), 'session': b.get('session'), 'avail': b.get('available'),
            'qty': b.get('quantity')}


def probe(out, u, tk, direction, trig_id, k, price, kind='probes', sizes=None):
    """One executable probe of ticker tk in the direction `direction`: Jupiter at each size, Backpack at the same shares (entry
    probes only), HL book. kind='exits' is the seat 4 exit probe (no broker)."""
    dec = unit(tk['decimals'], price['mult'])
    row = {'t': time.time(), 'id': trig_id, 'k': k, 'ticker': tk['ticker'], 'dir': direction, 'mult': price['mult'], 'sizes': {}}
    books = {}
    for coin in tk['perps'][:1]:                  # the first perp (xyz when it exists) is the hedge
        st, b = http(HL, {'type': 'l2Book', 'coin': coin}, B_HL)
        if st == 200 and isinstance(b, dict):
            books[coin] = [[[float(l['px']), float(l['sz'])] for l in side[:20]] for side in b['levels']]
    row['books'] = books
    for q in (sizes or SIZES):
        if direction < 0:                         # pool cheap: buy tokens with q USDC
            j = jup_quote(USDC, tk['mint'], q * 1e6)
            shares = j['out'] / dec if j.get('st') == 200 else None
            side = 'Ask'                          # sell shares at the broker
        else:                                     # pool rich: sell tokens worth q
            raw = q / price['token_usd'] * dec
            j = jup_quote(tk['mint'], USDC, raw)
            shares = j['in'] / dec if j.get('st') == 200 else None
            side = 'Bid'                          # buy shares at the broker
        bq = None
        if shares and kind in ('probes', 'sprobes'):
            bq = bp_quote(tk['ticker'], side, shares)
            if (bq.get('st') != 200 or not bq.get('est') or bq.get('avail') is False) and shares >= 1:      # outside regular hours the broker takes whole shares only
                bq = bp_quote(tk['ticker'], side, math.floor(shares)); bq['floored'] = math.floor(shares)
        row['sizes'][str(q)] = {'jup': j, 'shares': shares, 'bp': bq}
    write(out, kind, row)


def prices(u):
    """Token price, stock price and multiplier per mint (Jupiter Price v3), and perp mids (Hyperliquid)."""
    res, mints = {}, [t['mint'] for t in u['tickers']]
    for i in range(0, len(mints), 50):
        st, px = http(JUP_PRICE + ','.join(mints[i:i + 50]), bucket=B_JUP)
        if st != 200: continue
        for m, v in px.items():
            if not v: continue
            sd = v.get('stockData') or {}; sc = v.get('scaledUiConfig') or {}
            res[m] = {'token_usd': v.get('usdPrice'), 'stock': sd.get('price'), 'stock_t': sd.get('updatedAt'),
                      'mult': float(sc.get('multiplier') or 1.0), 'blk': v.get('blockId')}
    mids = {}
    for dx in u['dexes']:
        st, m = http(HL, {'type': 'allMids', 'dex': dx}, B_HL)
        if st == 200: mids.update(m)
    return res, mids


def edge_at(tk, direction, j, ref, mult, q=CHECK_Q):
    """Executable edge of a trade of q USD (CHECK_Q by default) against a reference per share: +1 sells tokens, -1 buys them. None if no quote."""
    if not ref or j.get('st') != 200 or not j.get('in') or not j.get('out'): return None
    _, tp = jup_px(direction, q, j, unit(tk['decimals'], mult))
    return tp / ref - 1 if direction > 0 else ref / tp - 1


def quote_check(tk, direction, price, q=CHECK_Q):
    dec = unit(tk['decimals'], price['mult'])
    if direction > 0: return jup_quote(tk['mint'], USDC, q / price['token_usd'] * dec)
    return jup_quote(USDC, tk['mint'], q * 1e6)


def cmd_record(out):
    out_ok(out)
    u = json.load(open(os.path.join(out, 'universe.json')))
    by_mint = {t['mint']: t for t in u['tickers']}
    cool = {}; scool = {}; open4 = {}; busy = set()
    pending = []                                   # (due_time, kind, args)
    lock = threading.Lock()

    def check(tk, d, p, perp_mid):
        """Stage 2: one executable quote. Trigger (and schedule the probes) if the edge against the stock or the perp is >= EDGE."""
        j = quote_check(tk, d, p)
        e1, e4 = edge_at(tk, d, j, p['stock'], p['mult']), edge_at(tk, d, j, perp_mid, p['mult'])
        now = time.time()
        write(out, 'checks', {'t': now, 'ticker': tk['ticker'], 'dir': d, 'e1': e1, 'e4': e4, 'jup': j})
        if max((x for x in (e1, e4) if x is not None), default=-1) >= EDGE:
            tid = f"{tk['ticker']}-{int(now)}"; cool[tk['mint']] = now + TRIG_COOL
            write(out, 'triggers', {'t': now, 'id': tid, 'ticker': tk['ticker'], 'e1': e1, 'e4': e4, 'dir': d, 'price': p})
            with lock:
                for k in FOLLOW: pending.append((now + k, 'probe', (tk, d, tid, k, p, 'probes', SIZES + EXTRA_SIZES if k == 5 else SIZES)))
                if e4 is not None: open4[tid] = {'tk': tk, 't': now, 'dir': d, 'next': now + EXIT_EVERY, 'p': p}
        else:
            cool[tk['mint']] = now + CHECK_COOL
            g1 = gap(p['token_usd'], p['stock'])
            if g1 is not None and FLAG <= abs(g1) <= UNIT_ERR and (g1 > 0) == (d > 0) and now >= scool.get(tk['mint'], 0):
                scool[tk['mint']] = now + TRIG_COOL          # curve study: is the gap executable at a small size? (seat 1 only)
                j2 = quote_check(tk, d, p, SMALL_Q); e1s = edge_at(tk, d, j2, p['stock'], p['mult'], SMALL_Q)
                write(out, 'schecks', {'t': time.time(), 'ticker': tk['ticker'], 'dir': d, 'e1': e1, 'e1s': e1s, 'jup': j2})
                if e1s is not None and e1s >= EDGE:
                    tid = f"{tk['ticker']}-{int(now)}s"
                    write(out, 'striggers', {'t': time.time(), 'id': tid, 'ticker': tk['ticker'], 'e1': e1, 'e1s': e1s, 'dir': d, 'price': p})
                    with lock: pending.append((time.time() + 5, 'probe', (tk, d, tid, 5, p, 'sprobes', SMALL_SIZES)))

    def exit_check(tid, e, perp_mid, p):
        """Seat 4: the closing trade at CHECK_Q; exit probe when its edge against the perp mid is >= EXIT_EDGE, or at MAX_HOLD."""
        tk = e['tk']; now = time.time()
        j = quote_check(tk, -e['dir'], p)
        x = edge_at(tk, -e['dir'], j, perp_mid, p['mult'])
        write(out, 'exit_checks', {'t': now, 'id': tid, 'edge': x, 'held': now - e['t']})
        if (x is not None and x >= EXIT_EDGE) or now - e['t'] >= MAX_HOLD:
            probe(out, u, tk, -e['dir'], tid, 'exit', p, 'exits')
            with lock: open4.pop(tid, None)
        else:
            with lock: e['next'] = now + EXIT_EVERY

    def worker():
        while True:
            job = None
            with lock:
                pending.sort(key=lambda x: (x[0], x[1] != 'probe'))
                if pending and pending[0][0] <= time.time(): job = pending.pop(0)
            if not job: time.sleep(0.2); continue
            try:
                if job[1] == 'probe': probe(out, u, *job[2])
                elif job[1] == 'check': check(*job[2])
                else: exit_check(*job[2])
            except Exception as ex:
                write(out, 'errors', {'t': time.time(), 'where': job[1], 'err': repr(ex)[:300]})
            finally:
                if job[1] != 'probe':
                    with lock: busy.discard(job[2][0]['mint'] if job[1] == 'check' else job[2][0])

    for _ in range(3): threading.Thread(target=worker, daemon=True).start()
    while True:
        t0 = time.time()
        try:
            px, mids = prices(u)
        except Exception as ex:
            write(out, 'errors', {'t': t0, 'where': 'prices', 'err': repr(ex)[:300]}); time.sleep(LOOP_S); continue
        snap = {}; mid_of = {}
        for m, p in px.items():
            tk = by_mint[m]
            perp_mid = next((float(mids[c]) for c in tk['perps'] if mids.get(c)), None); mid_of[m] = (perp_mid, p)
            g1, g4 = gap(p['token_usd'], p['stock']), gap(p['token_usd'], perp_mid)
            snap[tk['ticker']] = [p['token_usd'], p['stock'], perp_mid, p['mult'], g1, g4]
            g = max((x for x in (g1, g4) if x is not None), key=abs, default=None)
            if g is None or abs(g) < FLAG or abs(g) > UNIT_ERR or t0 < cool.get(m, 0) or m in busy: continue
            with lock:
                busy.add(m); pending.append((t0, 'check', (tk, 1 if g > 0 else -1, p, perp_mid)))
        with lock:
            for tid, e in list(open4.items()):
                m = e['tk']['mint']
                if t0 >= e['next'] and tid not in busy and m in mid_of and mid_of[m][0]:
                    busy.add(tid); e['next'] = t0 + 10 ** 9
                    pending.append((t0, 'xcheck', (tid, e, mid_of[m][0], mid_of[m][1])))
        write(out, 'snaps', {'t': t0, 'p': snap})
        time.sleep(max(0.5, LOOP_S - (time.time() - t0)))


# ---------------- score ----------------
def load(out, kind):
    rows = []
    for f in sorted(glob.glob(os.path.join(out, f'{kind}-*.jsonl.gz'))):
        with gzip.open(f, 'rt') as fh:
            for line in fh:
                try: rows.append(json.loads(line))
                except ValueError: pass
    return rows


def parse_utc(s):
    import calendar
    return calendar.timegm(time.strptime(s, '%Y-%m-%dT%H:%M'))


def score(out, t0, t1, latency):
    """Seat 1 nets and seat 4 entry legs at the first probe at least `latency` s after the trigger (actual probe time)."""
    u = json.load(open(os.path.join(out, 'universe.json')))
    dec = {t['ticker']: 10 ** t['decimals'] for t in u['tickers']}
    trig = {r['id']: r['t'] for r in load(out, 'triggers') if t0 <= r['t'] < t1}
    by = collections.defaultdict(list)
    for r in load(out, 'probes'):
        if r['id'] in trig: by[r['id']].append(r)
    s1 = {q: collections.defaultdict(list) for q in SIZES}
    s1w = {q: collections.defaultdict(list) for q in SIZES}     # stress: the broker limit `price` (RFQ settles at it or better)
    s4e = {}
    sess = collections.Counter(); feas = collections.Counter(); delays = []
    for tid, rs in by.items():
        rs = sorted((r for r in rs if r['t'] - trig[tid] >= latency), key=lambda r: r['t'])
        if not rs: continue
        r = rs[0]; delays.append(r['t'] - trig[tid]); d = r['dir']; dc = dec[r['ticker']] / r.get('mult', 1.0)
        for q in SIZES:
            z = r['sizes'].get(str(q)) or {}; j = z.get('jup') or {}; b = z.get('bp') or {}
            if j.get('st') != 200 or not j.get('in') or not j.get('out'): continue
            sh, tp = jup_px(d, q, j, dc)
            if b.get('st') == 200 and b.get('est') and b.get('avail') is not False:
                used = b.get('floored') or sh
                feas[q] += 1; sess[b.get('session')] += 1
                net = seat1_net(d, used, tp, float(b['est']))
                if net > 0: s1[q][r['ticker']].append(net)
                if b.get('px'):
                    net = seat1_net(d, used, tp, float(b['px']))
                    if net > 0: s1w[q][r['ticker']].append(net)
            for coin, bk in (r.get('books') or {}).items():
                px = book_fill(bk[1] if d > 0 else bk[0], sh)      # buy the perp at the asks / sell at the bids
                if px is None: continue
                for fk, fee in HL_TAKER.items():
                    if fk == 'growth' and not coin.startswith('xyz:'): continue
                    s4e.setdefault((q, fk), []).append((tid, r['ticker'], d, sh, seat4_leg(d, sh, tp, px, fee), r['t']))
                break
    return s1, s1w, s4e, sess, feas, delays


def score4(out, s4e, t1):
    """Seat 4 round trip: the entry leg plus the exit leg at the exit probe of the same trigger, taken only when the entry
    leg is > 0 (the trader sees the executable edge before the entry). No exit probe by the end of the data: counted, not scored."""
    u = json.load(open(os.path.join(out, 'universe.json')))
    dec = {t['ticker']: 10 ** t['decimals'] for t in u['tickers']}
    exits = {r['id']: r for r in load(out, 'exits')}
    res, missing = {}, collections.Counter()
    for (q, fk), lst in s4e.items():
        nets = collections.defaultdict(list)
        for tid, ticker, d, sh, entry, te in lst:
            if entry <= 0: continue
            ex = exits.get(tid)
            if not ex or ex['t'] <= te: missing[(q, fk)] += 1; continue
            j = (ex['sizes'].get(str(q)) or {}).get('jup') or {}
            bk = next(iter((ex.get('books') or {}).values()), None)
            if j.get('st') != 200 or not j.get('in') or not j.get('out') or not bk: missing[(q, fk)] += 1; continue
            _, tp = jup_px(-d, q, j, dec[ticker] / ex.get('mult', 1.0))
            px = book_fill(bk[1] if -d > 0 else bk[0], sh)
            if px is None: missing[(q, fk)] += 1; continue
            nets[ticker].append(entry + seat4_leg(-d, sh, tp, px, HL_TAKER[fk]))
        res[(q, fk)] = nets
    return res, missing


def cmd_score(out, start, end):
    import statistics
    t0, t1 = parse_utc(start), parse_utc(end); hours = (t1 - t0) / 3600
    trig = [r for r in load(out, 'triggers') if t0 <= r['t'] < t1]
    snaps = [r for r in load(out, 'snaps') if t0 <= r['t'] < t1]
    errs = [r for r in load(out, 'errors') if t0 <= r['t'] < t1]
    print(f'Window {start} -> {end} UTC ({hours:.1f} h). Snapshots {len(snaps)}, triggers {len(trig)}, '
          f'tickers with a trigger {len({r["ticker"] for r in trig})}, errors {len(errs)}.\n')
    for lat in (5, 30):
        s1, s1w, s4e, sess, feas, delays = score(out, t0, t1, lat)
        r4, missing = score4(out, s4e, t1)
        print(f'## Latency {lat} s (median actual probe delay {statistics.median(delays) if delays else float("nan"):.1f} s)\n')
        print('| Seat | Size a trade (deposit) | Trades | Sum − infra USD | Without best trade | Without best ticker | Verdict |')
        print('|---|---|---|---|---|---|---|')
        for q in SIZES:
            v = verdict(s1[q], hours)
            print(f"| 1 | {q} ({2*q}) | {v['n']} | {v['sum']:,.2f} | {v['wo_best']:,.2f} | {v['wo_ticker']:,.2f} | {'PASS' if v['pass'] else 'FAIL'} |")
        for q in SIZES:
            v = verdict(s1w[q], hours)
            print(f"| 1, broker limit (stress) | {q} ({2*q}) | {v['n']} | {v['sum']:,.2f} | {v['wo_best']:,.2f} | {v['wo_ticker']:,.2f} | reported |")
        for (q, fk) in sorted(r4):
            v = verdict(r4[(q, fk)], hours)
            print(f"| 4 ({fk}) | {q} ({2*q}) | {v['n']} | {v['sum']:,.2f} | {v['wo_best']:,.2f} | {v['wo_ticker']:,.2f} | {'PASS' if v['pass'] else 'FAIL'} |")
        print(f'\nBroker sessions seen: {dict(sess)}. Seat 1 probes with a broker quote, by size: {dict(feas)}. '
              f'Seat 4 entries with no usable exit: {dict((f"{q}/{fk}", n) for (q, fk), n in missing.items())}.\n')


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[:1] == ['universe'] and len(a) == 3: cmd_universe(a[1], a[2])
    elif a[:1] == ['record'] and len(a) == 2: cmd_record(a[1])
    elif a[:1] == ['score'] and len(a) == 4: cmd_score(a[1], a[2], a[3])
    else: sys.exit(__doc__)
