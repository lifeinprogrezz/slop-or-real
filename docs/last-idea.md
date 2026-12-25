# The last idea: a price gap in tokenized stocks

A tokenized stock trades on Solana. The same stock trades at a broker that can turn shares into tokens and back. When the two prices differ, buy on one side and sell on the other.

| Step | What the test included | Result on paper |
|---|---|---|
| 1. First 48 hours | Executable quotes, delay, fees. It assumed that you always have the stock and the cash on the right side | +$159 on a $2,000 deposit, 71 trades. Pass |
| 2. Next 42 hours | The same | +$32, 25 trades. Pass |
| 3. Cost study by several models, then a first capital curve | An estimate of the real fill price, refills, the server, and stock and cash on both sides | Below about $4,100 of capital, no version paid. This rests on one test day |
| 4. Two days with a frozen plan | All of the above. The plan was fixed before both days | +$6.21 on $10,000, 6 trades. **Fail** |

## Why step 4 is a fail with a profit

The rule was in [the pre-registration](rules/stock-gap-curve.md): profit above 0, 10 trades or more, and still a profit without the best stock. There were 6 trades and all of them were in one stock (BOT). Without it, each size that traded is below 0.

The $6.21 also leaves the price risk of the stock with you. With a hedge, the plan for $10,000 trades one stock only and makes $4.20.

This last read was early. It ran 1 hour and 23 minutes before the second market day closed, because I decided to close the project. At $10,000 a pass needed at least 4 more trades and a profit without BOT. The plan for $5,000 trades BOT only, so it could not pass. The rule closes the idea only after two failed windows in a row with no size above 0. This was one window, and some sizes were above 0. So the rule gave a fail, and the decision to close was mine. All sizes are in [`two-day-result.csv`](../data/stock-gap/two-day-result.csv).

## The number that moved it most

The broker shows a safe price and an estimated price. The real fill is between them. At 0 you get the good price, at 1 the bad one.

| Who | Answer |
|---|---|
| Grok | 0.15 |
| Claude Opus | 0.35 |
| Claude Fable | 0.50 |
| Composer, against public one-minute prices | 0.65 to 0.69 |

The first three worked blind. We planned with 0.5. At 1, three of the four main versions of the plan made almost nothing or lost money. Only real orders can measure it, and we sent none.
