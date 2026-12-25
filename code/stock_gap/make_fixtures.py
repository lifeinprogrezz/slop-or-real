"""SYNTHETIC fixtures for test_seat1_curve.py. A seeded random walk makes every price, quote, share count and time.
No row comes from a market, a broker or an API. The files have the same schema as the files of gap_live.py.
The ticker SYN, its mint and the date 2026-01-06 (before the recorder existed) are invented.
  python3 -I make_fixtures.py --write           # writes the files again in fixtures/
  python3 -I make_fixtures.py --out DIR         # writes them in DIR, outside the repo
"""
import calendar, gzip, json, math, os, random, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
SEED = 20260106
DAY, NEXT = '2026-01-06', '2026-01-07'                 # one market day: DAY 01:00 UTC to NEXT 01:00 UTC
TICKER, MINT = 'SYN', 'SYNTHETIC-MINT-NOT-A-REAL-TOKEN'
SIZES = (250, 500, 750, 1000)
RAW = 10 ** 6                                          # raw units a token share, and a USDC
N_TRIGGERS = 60


def iso(t):
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(int(t)))


def session(t):
    """Broker session at a UTC time, by winter hours of the US market."""
    h = (t % 86400) / 3600
    if 14.5 <= h < 21: return 'US_EQUITIES_REGULAR'
    if 9 <= h < 14.5: return 'US_EQUITIES_PRE_MARKET'
    if h >= 21 or h < 1: return 'US_EQUITIES_POST_MARKET'
    return 'US_EQUITIES_OVERNIGHT'


def broker(t, d, stock, shares, closed):
    """est = the stock price in cents. px = est moved against us by 10 bps in regular hours and 25 bps in the others."""
    reg = session(t) == 'US_EQUITIES_REGULAR'
    whole = {} if reg else {'floored': math.floor(shares)}
    qty = f'{shares:.6f}' if reg else str(math.floor(shares))
    if closed:
        return {'st': 200, 'est': None, 'px': None, 'session': None, 'avail': False, 'qty': qty, **whole}
    est = round(stock, 2)
    px = est + d * max(0.01, est * (0.0010 if reg else 0.0025))
    return {'st': 200, 'est': f'{est:.2f}', 'px': f'{px:.2f}', 'session': session(t), 'avail': True, 'qty': qty, **whole}


def probe(rng, t, tid, k, d, stock, gap):
    """Token price at a size = stock x (1 + d x (gap - impact)). d +1 sells tokens, d -1 buys tokens."""
    slope = rng.uniform(0.5e-6, 2.5e-6)                # price impact for each USD
    closed = rng.random() < 0.10
    sizes = {}
    for q in SIZES:
        if rng.random() < 0.03:                        # a quote that failed
            sizes[str(q)] = {'jup': {'st': 429, 'err': 'synthetic error'}, 'shares': None, 'bp': None}
            continue
        px = stock * (1 + d * (gap - slope * q))
        if d < 0:
            a, b = q * RAW, int(q / px * RAW); shares = b / RAW
        else:
            a = int(q / stock * RAW); shares = a / RAW; b = int(shares * px * RAW)
        sizes[str(q)] = {'jup': {'st': 200, 'in': a, 'out': b, 'impact': f'{slope * q:.8f}', 'route': ['SYNTHETIC']},
                         'shares': shares, 'bp': broker(t, d, stock, shares, closed)}
    return {'t': round(t, 3), 'id': tid, 'k': k, 'ticker': TICKER, 'dir': d, 'mult': 1.0, 'sizes': sizes}


def build(seed=SEED):
    """{file name: rows}, and universe.json as one object."""
    rng = random.Random(seed)
    t0 = calendar.timegm(time.strptime(DAY, '%Y-%m-%d')) + 3600
    files = {f'{kind}-{day}.jsonl.gz': [] for kind in ('snaps', 'triggers', 'probes') for day in (DAY, NEXT)}
    put = lambda kind, row: files[f"{kind}-{time.strftime('%Y-%m-%d', time.gmtime(row['t']))}.jsonl.gz"].append(row)
    stock = 50.0
    for i in range(24):
        stock_i = round(50.0 * (1 + 0.002 * math.sin(i)), 3)
        tok = round(stock_i * (1 + rng.uniform(-0.004, 0.004)), 6)
        put('snaps', {'t': t0 + 3600 * i + 5.0, 'p': {TICKER: [tok, stock_i, stock_i, 1.0, tok / stock_i - 1, tok / stock_i - 1]}})
    step = 86400 / N_TRIGGERS
    for i in range(N_TRIGGERS):
        last = i == N_TRIGGERS - 1                     # its fill probes land after the end of the market day
        t = t0 + 86400 - 4 if last else t0 + step * i + rng.uniform(30, step - 500)
        stock *= 1 + rng.uniform(-0.004, 0.004)
        d = 1 if rng.random() < 0.4 else -1
        gap = 0.008 if last else 0.001 + 0.005 * rng.random() ** 3
        tid = f'{TICKER}-{int(t)}'
        tok = round(stock * (1 + d * gap), 6)
        put('triggers', {'t': round(t, 3), 'id': tid, 'ticker': TICKER, 'e1': round(gap - 0.0005, 6), 'e4': round(gap - 0.001, 6), 'dir': d,
                         'price': {'token_usd': tok, 'stock': round(stock, 3), 'stock_t': iso(t), 'mult': 1.0, 'blk': 1000 + i}})
        for k, lo, hi in ((0, 0.5, 2.0), (5, 5.0, 20.0), (30, 30.0, 60.0)):
            now = stock * (1 + rng.uniform(-0.0004, 0.0004))
            put('probes', probe(rng, t + rng.uniform(lo, hi), tid, k, d, now, gap * (1 - 0.01 * k)))
    universe = {'note': 'SYNTHETIC. Made by make_fixtures.py. No market data.', 'built': t0, 'dexes': ['synthetic'],
                'tickers': [{'mint': MINT, 'ticker': TICKER, 'decimals': 6, 'perps': ['synthetic:SYN'], 'liq': 100000.0}]}
    return files, universe


def write(out, files, universe):
    os.makedirs(out, exist_ok=True)
    for name, rows in files.items():
        body = ''.join(json.dumps(r, separators=(',', ':')) + '\n' for r in rows).encode()
        with open(os.path.join(out, name), 'wb') as fh:
            fh.write(gzip.compress(body, mtime=0))
    with open(os.path.join(out, 'universe.json'), 'w') as fh:
        fh.write(json.dumps(universe, indent=1) + '\n')


if __name__ == '__main__':
    sys.path.insert(0, os.path.join(HERE, '..', 'check'))
    import writeguard
    target, rest = writeguard.pick(sys.argv[1:], os.path.join(HERE, 'fixtures'))
    if target is None or rest: sys.exit(__doc__)
    write(target, *build())
    print(f'wrote {target}')
