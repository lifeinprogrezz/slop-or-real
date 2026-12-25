# 13.4 million liquidity positions against holding

![Share below holding: 30.9% of positions, 51.6% of wallets](../../docs/img/4-positions-wallets.png)

**Scope:** 13,370,347 closed positions on Meteora DLMM, Orca Whirlpool and Raydium CLMM, opened from 2026-06-01 to 2026-12-12 UTC.

| | Count | Ended below holding | Median result |
|---|---|---|---|
| Positions | 13,370,347 | 30.9% | +0.011% of the deposit |
| Wallets, open positions included | 87,570 | 51.6% | −0.000% |

- Weighted by deposit, 41.1% of the value was in positions that ended below holding.
- Fees were $165.2 M. The loss against holding, before fees, was $136.8 M. The sum is +$28.4 M on $26.8 B of deposits.

## Files

| File | What it holds |
|---|---|
| [`tables.md`](tables.md) | The tables by venue, month and position life |
| [`aggregates.json`](aggregates.json) | The same numbers for a program |
| [`truth.json`](truth.json) | The check against the chain: 3,000 positions for each venue. All three passed |

## Definitions

- **Net against holding** = what came out (tokens and fees) minus what went in, all at the prices of the moment when the position closed.
- Network fees and account rent are **not** included. A median of +0.011% is $0.11 on $1,000, so for many positions the network fee decides the sign.
- The deposit value counts each deposit. A position that deposits again many times counts each time.
- The wallet rows also hold the positions that were still open on 2026-12-12.
- Out of the headline: launch deposits at a price that the depositor sets, pools with fewer than 3 owners, pairs with no dollar price, and positions opened before the period.
- One wallet is not always one person.
- Meteora holds 91% of the positions, so the headline is mostly Meteora. Read the venue rows too.

There is no wallet-level or position-level file here on purpose.
