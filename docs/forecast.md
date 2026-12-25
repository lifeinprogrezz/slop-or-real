# Can the last weeks of a pool forecast the next one?

A little. We tried two things with the 13.4 million positions: a forecast and synthetic markets. The forecast passed a rule that we fixed before the test. The synthetic markets failed theirs.

## The forecast

**Question:** next week, what share of the liquidity providers of a pool will end more than 0.1% below holding?

**Formula:** `p = v + n / (n + 50) × (own − v)`

- `own` is that share in the same pool over the last 28 days, and `n` is the number of owners behind it.
- `v` is the average share over the pools of the same venue in the same 28 days.
- A pool with no history gets `v`.

We chose the formula on June to October and judged it one time on five weeks from 1 November to 5 December: 3,610 pool-weeks.

| Pools, by forecast | Owners that ended below holding |
|---|---|
| Highest fifth | 25% |
| Lowest fifth | 10% |

The error (Brier score) was 0.0036 lower than with the venue average alone. The bar was 0.0025. The 90% interval is 0.0025 to 0.0048, and all five weeks were better.

**What it does not say:**

- It does not say that a position will earn. It describes the crowd, against holding, before network fees, for positions that closed within 7 days.
- It does not time the market. It reads a slow habit of the pool.
- It adds nothing on new pools, which were 32% of the test. On Meteora alone the gain (0.0023) was below the bar.
- Five weeks of one autumn are a first screen, not a proof.
- The gain is 2.5% of the error. To use the formula you need the closed positions of the pool.

## The synthetic markets

The plan was a set of false markets where no strategy has an edge. An agent could then see how often luck looks like skill.

They were not realistic enough. A classifier told false from real in all three venues (AUC 0.74 to 0.87, where 0.5 is a coin flip). The false markets had too many extreme results. Our rule said that a failed set is not published, so it is not here. No unread data is left for a second try.
