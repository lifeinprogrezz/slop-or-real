#!/usr/bin/env python3
"""Joins the facts of the authors with the verdicts of the checkers into data/facts.json. Input: a folder with facts-*.json and check-*.json.
A fact without a check stops the build. The private source path and quote stay out of the public file."""
import json, sys
from pathlib import Path
FITS = {'memecoin_sniping': 'trades in new or small Solana memecoins', 'copy_trading': 'copying wallets, traders, vaults or signals', 'prediction_market': 'bots or traders on Polymarket or Kalshi', 'arbitrage': 'bots that trade price gaps',
        'liquidity': 'money put into a liquidity pool', 'market_making': 'bots that quote both sides', 'funding': 'funding-rate or delta-neutral yield', 'yield_lending': 'vaults, lending and yields', 'stablecoin': 'stablecoin yields and depegs', 'options': 'income from options',
        'trend_trading': 'rules on price charts, backtests of such rules', 'tax_spain': 'readers who pay tax in Spain', 'backtest': 'backtests and paper results', 'ai_agent': 'research or checks that an AI did', 'costs': 'moving money in and out of crypto', 'any': 'any claim', 'tokenized_stocks': 'stock tokens', 'airdrop_rewards': 'reward programs'}
src = Path(sys.argv[1]); out = Path(__file__).parent.parent / 'data/facts.json'
checks = {(c['file'].split('/')[-1], c['id']): c for f in sorted(src.glob('check-*.json')) for c in json.loads(f.read_text())}
sel = json.loads((src / 'select.json').read_text())
ranks = json.loads((src / 'ranks.json').read_text())
links = json.loads((src / 'links.json').read_text()) if (src / 'links.json').exists() else {}
rows, seen, missing = [], set(), []
for f in sorted(src.glob('facts-*.json')):
    for x in json.loads(f.read_text()):
        c = checks.get((f.name, x['id']))
        if c is None: missing.append(x['id']); continue
        if c['verdict'] == 'drop': continue
        x = {**x, **{k: c[k] for k in ('fact', 'means', 'n', 'kind', 'caveat', 'mechanism', 'keywords') if c['verdict'] == 'fix' and c.get(k)}, 'id': c.get('new_id', x['id'])}
        assert x['id'] not in seen, x['id']; seen.add(x['id'])
        rows.append({k: x[k] for k in ('id', 'mechanism', 'keywords', 'fact', 'means', 'n', 'kind', 'caveat')} | {'source': links.get(x['id'], f'mcp/data/facts.json#{x["id"]}'), 'rank': 1 if x['id'] in ranks['strong'] else 3 if x['id'] in ranks['weak'] else 2,
                     'pairs': ['/'.join(p) for p in sel['pairs'].get(x['id'], [])], 'scope': dict(zip(('platforms', 'actions'), sel['scope'].get(x['id'], [[], []]))), 'fits': sel['fits'].get(x['id'], FITS[x['mechanism'][0]])})
rows = [r for r in rows if r['pairs'] or (r['scope']['platforms'] and r['scope']['actions'])]  # a finding that no question can reach stays out
if missing and '--draft' not in sys.argv: sys.exit(f'not checked: {missing}')
out.write_text(json.dumps(rows, ensure_ascii=False, indent=1) + '\n'); print(len(rows), 'facts,', len(missing), 'not checked')
