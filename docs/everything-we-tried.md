# Everything we tried

Each row is a paper test, a replay of past data or a desk study. None used real money. Results are after the costs that the test included, and before tax. A row says what we found in our data. It does not say that nobody can make it work. Smaller ideas are left out.

| Idea | What we found |
|---|---|
| Copy the liquidity providers that win | No group of winners kept winning in a clean test ([story](false-lead.md)) |
| Pick pools by a forecast of fees and volatility | Four past days, with no swap cost: +$14 per position-day. Live for 48 hours: +$44 for that same version, and **−$141** for the version with real swap costs (median −$25, and one pool made almost half of the loss) |
| Move a tight range with the price in busy minutes | The version that we picked on past data lost 0.13% per cycle in the main test pools |
| A hedged range on DOGE-SOL | **4 of 4 live weeks passed on paper: +3.9% to +11.4% a month on $10,000, before the server and the euro hedge.** A replay of earlier weeks passed 2 of 6 ([details](#doge-sol)) |
| Provide liquidity in new stock-token pools | Four rules worked on September and October. All four lost on November and December |
| Provide liquidity in new token pools | The median position in a new pool ended 38% below holding SOL after 7 days |
| Forecast how the owners of a pool will do next week | **Passed a small bar on five weeks.** It describes the crowd and is not a trading rule ([story](forecast.md)) |
| Copy smart wallets | −15.2% a trade for a copier who is 60 seconds late (29 sampled trades) |
| Price gap in tokenized stocks, broker against chain | [The last idea](last-idea.md) |
| Price gap in tokenized stocks, chain against perpetual futures | Lost at each size in both paper tests |
| Funding-rate trade on BTC and ETH | 3.7% a year in dollars in a weak year. Below its bar |
| Perp-exchange pool (JLP) with a hedge | −2.0% a year in euros over 30 days on paper |
| Rotate between lending pools | 4.8% a year in euros over 30 days on paper, or 0.7% with only the safest pools. Both below their bars |
| Leveraged stablecoin loops | 5.5% to 6.8% a year in dollars. Below the bar for their risk |
| Sell options | 6.1% a year in euros before tax for the rule that we fixed in advance. Below the bar for its risk. The best of 24 variants had 13.0%, but that can be luck |
| A stablecoin pool with rewards (Mento) | **$50,000: 9.2% a year in euros after a hedge, over 30 days on paper. It passed its 8.05% bar.** $10,000: 5.1%, a fail ([details](#mento)) |

## The two lines that passed

### DOGE-SOL

A liquidity range of ±1% on Meteora, set each Monday, with a short hedge of both tokens. It ran on live data with no money, for the four weeks from 23 November to 21 December.

| Net, % a month | Week 1 | Week 2 | Week 3 | Week 4 |
|---|---|---|---|---|
| $10,000, as the paper test counts it | +4.35 | +11.44 | +3.93 | +5.21 |
| $10,000, also after a $70 a month server line and the euro hedge | +3.5 | +10.6 | +3.1 | +4.3 |
| €1,600, also after the same two costs | +0.4 | +7.9 | +0.05 | +1.4 |

All figures are estimates and before tax. The bar of the paper test was 2% a month, on the first row. The first rule asked for 3 of 4 weeks. We dropped that rule after week 1, to judge sooner. So 4 of 4 is a reported result, not a formal verdict.

What speaks against it:

- A replay of six earlier weeks passed only 2 of 6. We wrote the rule of that replay before we ran it. One of the six overlaps the data that gave us the idea. Without it, 1 of 5 passed.
- Real liquidity providers who held for 3 days or more lost 12.3% a month in those earlier weeks.
- Four weeks are few. Without the best week, the €1,600 average is about +0.6% a month.

I closed the project with a wrong summary of this line: "+$3 in 48 hours". That was one short window of one size. Then I read the full result above and decided again to keep the line closed. That was my decision. No test rule closed it.

### Mento

It passed on 30 days of paper, at one size only. What speaks against it:

- The pass is on the average only. The low end of the estimate (7.5%, a one-sided 80% bound) is under the 8.05% bar.
- Most of the yield comes from a reward program that is renewed in short rounds, so it can stop. The last round that we saw ended on 22 December, with no next round published that morning.
- Our risk review set a limit of €10,000 for this line. The size that passed is almost five times that limit.

## How the bar worked

Yield lines had to beat a one-year euro government bill (3.045%) plus up to 5 points for risk. The later trading and liquidity tests had to end above 0 after all costs.
