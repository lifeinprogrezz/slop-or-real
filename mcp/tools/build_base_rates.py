"""Aggregate cells for lp_base_rates. Reads the private position table, writes only cells that pass the privacy floor.

Floor: 1,000 positions, 100 wallets, no wallet above 25 % of the cell. When a child cell of a published parent is
withheld, the smallest published siblings are withheld too, until the hidden group itself passes the floor. So a
subtraction (parent minus published children) never gives a group under the floor. Counts are rounded.
"""
import duckdb, json, sys, itertools
SRC, OUT = sys.argv[1], sys.argv[2]
c = duckdb.connect(); c.execute("set memory_limit='4GB'; set threads=4; set temp_directory='.tmp'")
c.execute(f"""create temp table p as select venue, month, owner, net_usd, dep_usd, fee_usd, loss_bf_usd,
 net_usd/dep_usd*100 as pct,
 case when t_close-t_create<3600 then 'under_1h' when t_close-t_create<86400 then '1h_to_1d'
      when t_close-t_create<604800 then '1d_to_7d' else 'over_7d' end as life,
 case when max_dep_usd_t is null then 'unknown' when max_dep_usd_t<10 then 'under_10' when max_dep_usd_t<100 then '10_to_100' when max_dep_usd_t<1000 then '100_to_1k'
      when max_dep_usd_t<10000 then '1k_to_10k' else 'over_10k' end as deposit_bucket
 from '{SRC}' where include='in' and valued and not open_end and not has_limit and not thin_pool and not venue_flag""")
tot = c.execute("select count(*), count(distinct owner), avg((net_usd<0)::int), median(pct), sum(fee_usd) from p").fetchone()
print('headline', tot); assert tot[0] == 13370347
def cells(dims):
    d = ', '.join(dims); sel = (d + ',') if dims else ''; g = f'group by {d}' if dims else ''; pb = f'partition by {d}' if dims else ''
    q = f"""with w as (select {sel} owner, count(*) n, sum(net_usd) net from p group by {sel} owner),
      ws as (select {sel} count(*) nw, max(n) mx, avg((net<0)::int) wb from w {g}),
      a as (select {sel} count(*) n, avg((net_usd<0)::int) b, avg((net_usd-0.01<0)::int) b1, avg((net_usd-0.10<0)::int) b10,
        sum(case when net_usd<0 then dep_usd end)/sum(dep_usd) bv, quantile_cont(pct,[0.05,0.25,0.5,0.75,0.95]) q,
        sum(fee_usd) filter (where loss_bf_usd<0) / nullif(-sum(loss_bf_usd) filter (where loss_bf_usd<0),0) fl from p where dep_usd>0 {g})
      select {', '.join('a.'+x for x in dims)+',' if dims else ''} a.n, ws.nw, ws.mx, a.b, a.b1, a.b10, a.bv, a.q, a.fl, ws.wb
      from a {'join ws using ('+d+')' if dims else ', ws'}"""
    out = []
    for r in c.execute(q).fetchall():
        k = dict(zip(dims, r[:len(dims)])); n, nw, mx, b, b1, b10, bv, qq, fl, wb = r[len(dims):]
        out.append(dict(key=k, n=n, nw=nw, mx=mx, v=dict(share_below_holding_pct=b, share_below_after_1_cent_pct=b1, share_below_after_10_cents_pct=b10,
              share_below_by_deposit_value_pct=bv, wallets_net_below_pct=wb, net_pct_of_deposit=qq, fees_over_loss=fl)))
    return out
ok = lambda n, nw, mx: n >= 1000 and nw >= 100 and mx <= .25*n
def publish(dims, parent):
    cs = cells(dims); groups = {}
    for x in cs: groups.setdefault(tuple(x['key'][d] for d in parent), []).append(x)
    res = []; hid = 0
    for g in groups.values():
        keep = sorted([x for x in g if ok(x['n'], x['nw'], x['mx'])], key=lambda x: x['n']); drop = [x for x in g if x not in keep]
        while drop and keep and not (sum(x['n'] for x in drop) >= 1000 and max(x['nw'] for x in drop) >= 100 and sum(x['mx'] for x in drop) <= .25*sum(x['n'] for x in drop)):
            drop.append(keep.pop(0))
        hid += len(drop); res += keep
    print(dims, 'published', len(res), 'withheld', hid)
    return res
r1 = lambda x, k=1: None if x is None else round(x*100, k)
def fmt(x):
    v = x['v']; q = v['net_pct_of_deposit']; nd = -2 if x['n'] >= 10000 else -1
    return dict(**x['key'], n_positions=int(round(x['n'], nd)), n_wallets=int(round(x['nw'], -1)),
      share_below_holding_pct=r1(v['share_below_holding_pct']), share_below_after_1_cent_pct=r1(v['share_below_after_1_cent_pct']), share_below_after_10_cents_pct=r1(v['share_below_after_10_cents_pct']),
      share_below_by_deposit_value_pct=r1(v['share_below_by_deposit_value_pct']), wallets_net_below_pct=r1(v['wallets_net_below_pct']),
      net_pct_of_deposit=dict(zip(('p5','p25','p50','p75','p95'), [round(z, 3) for z in q])), fees_over_loss=None if v['fees_over_loss'] is None else round(v['fees_over_loss'], 2))
tables = [('all', [], []), ('venue', ['venue'], []), ('venue_month', ['venue','month'], ['venue']), ('venue_life', ['venue','life'], ['venue']),
          ('venue_deposit', ['venue','deposit_bucket'], ['venue']), ('venue_life_deposit', ['venue','life','deposit_bucket'], ['venue','life'])]
res = {}
for name, dims, par in tables:
    res[name] = sorted([fmt(x) for x in publish(dims, par)], key=lambda x: [str(x.get(d)) for d in dims])
out = dict(version=1, as_of='2026-12-12', period=['2026-06-01','2026-12-12'], kind='measured', source='mcp/EVIDENCE.md#lp-base-rates',
  scope='closed positions on Meteora DLMM, Orca Whirlpool and Raydium CLMM (Solana), opened in the period; pools with 3 owners or more',
  floor=dict(positions=1000, wallets=100, max_wallet_share=.25),
  caveats=['Network fees and rent are not in the result. The 1 cent and 10 cent columns are scenarios.',
    'life is known only after the close, so it is not a forecast for a planned holding time.',
    'share_below_by_deposit_value_pct follows turnover: a bot that deposits again counts each time.',
    'Positions still open on 2026-12-12 are out. They were below holding in 58 to 70 % of cases, so long lives look better here than they were.',
    'deposit_bucket is the largest single deposit of the position. One wallet is not always one person. Counts are rounded.'],
  tables=res)
json.dump(out, open(OUT, 'w'), separators=(',', ':'), ensure_ascii=False)
