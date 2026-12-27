# Evidence

Each answer of the toolkit points to one paragraph of this file. A paragraph says what was measured, how, on which sample, when, and what it cannot show.

The full reports are private, because they hold wallet addresses. So you cannot check most paragraphs from here. Treat them as claims of one project with a date. Where a public file of this repo holds the numbers, the paragraph names it.

Words: "USD a position-day" is the result of one position in one day. "bps" is 0.01 %. A "variant" is one setting of a rule that we tried. No test used real money. 1,856 USD is a test size, not advice.

## Gaps between a test and the chain

### hourly-liquidity

We took 7,619 closed positions with constant liquidity from the chain and computed the fees that a model gives them. The model took the liquidity of other people from a snapshot at the start of each hour. Then we divided the real fees by the model fees, as sums over each pool. DJT-USDC (Orca) gave 0.607, VVV-USDC (Raydium) 0.516, WSOL-FRONTIER (Raydium) 0.565 and ZEC-USDC (Orca) 0.988. For holds under 1 hour the four values were 0.509, 0.436, 0.485 and 0.978. For 8 to 24 hours they were 0.888, 0.950, 0.520 and 0.982, and for 1 to 7 days 0.844, 0.868, 1.042 and 0.996. Holds of 1 to 8 hours were not published apart. The median position was near 1 in each pool (0.90 to 1.00). The error sits in the short positions that earn the most, because liquidity arrives inside the hour. Positions with a fee under a small floor have no ratio: 3,380 positions have one. Data to 2026-11-22. Limits: 4 pools, two venues, no Meteora pool, and VVV-USDC has only 108 ratios. The snapshot test was a sensitivity of the study, not its main question.

### per-swap-liquidity

We computed the fees of the same 7,619 positions with the active liquidity that each swap reports. The sums of real over model fees were 1.004 (DJT-USDC), 1.000 (ZEC-USDC), 1.141 (VVV-USDC) and 1.069 (WSOL-FRONTIER). The medians were 1.000 to 1.014. A second replay compared the full value change: 7 of 9 groups passed and the medians were 0.999 to 1.003. The two groups that did not pass had a clear cause: Raydium logs that are cut short, and a token with a transfer fee. A replay that left the copied position inside the liquidity of the others paid it too little: real fees were 1.006 to 1.385 times that model. Data to 2026-11-22. Limit: this is close to an identity, because the liquidity comes from the same swaps. It proves the arithmetic, not a forecast.

### hedge-price

A pool of a tokenized stock follows its perp with a delay. A test that values the hedge at the pool price does not see the loss from that delay. We simulated a hedged position of 1,856 USD in each of 100 pools with every swap of the week 2026-11-17 to 2026-11-24, and valued the hedge both ways. 99 pools had a hedge. With a range that did not move, the difference was negative in 92 of 99 pools: median -25.5 USD, middle half -39.0 to -8.8 USD. With a range that moved, it was negative in 97 of 99: median -82.4 USD, middle half -143.5 to -53.5 USD. The number of pools above 0 after all costs fell from 21 to 5 (fixed) and from 23 to 7 (moving). Perp candles of 5 minutes were used, so faster moves are not seen. With 15-minute candles a part of the loss disappears from view. The size of the loss is an estimate: the prices are real, the positions are simulated. Limits: one week, one position size, one range width, tokenized stocks on Orca and Raydium only. The sign test was added after the data was read.

### hedge-sign-flip-example

The same rule on the same pool and week gave +93.6 USD with the hedge valued at the pool price and -2.4 USD with the hedge valued at the perp price. The second test also used a perp with a lower cost. With pool valuation it reproduces the first result (+90.8 USD), so the valuation explains almost all of the change. This is one rule on one pool in one week. It is an example, not a rate.

### hedge-size-at-perp-price

After the hedge-price result we expected that a hedge sized at the perp price would lose less. It lost more. In the test half, 2026-11-21 10:00 to 2026-11-24 22:00 UTC, the median difference for each pool was -2.1 to -2.3 USD with a fixed range and -10.3 to -14.9 USD with a moving range. 81 tokenized-stock pools and 13 crypto pools were in the test. All values use the perp price for the result. The best variant still lost 1,407 USD over the 81 stock pools. Limits: 43 variants, 3.5 days, simulated positions on real swaps.

### hedge-liquidation

We read the forced-close price of a short with 10 times leverage on tokenized-stock perps: +4.8 % from the entry. We then counted the days on which the high of the stock passed that distance from the close of the day before. Of 60 days it was 25, 22, 21, 17, 10 and 1, for six stocks. In another test, 10 hedges of moving ranges were closed by force under perp prices while the pool price did not show it. Data: 60 days to 2026-12-19, and 2026-11-17 to 2026-11-24. Limits: volatile stock tokens, daily highs, no added margin.

### recentre-swap-cost

When price leaves a balanced range the position holds one token. To open the next range, about half of it must be swapped. On 2026-12-01 and 2026-12-02 we asked a swap aggregator for a round trip of 1,856 USD in 66 pools that a rule had picked. Half of the round-trip loss was 25.5 bps in the median pool, 6.6 to 77.5 bps in the middle half, 0.1 lowest and 181 highest. Liquid stock tokens cost 1 to 10 bps and long-tail tokens 50 to 180 bps. In the 48-hour live test of that rule (59 position-days, 46 pools) the fees were 6,718 USD, the volatility cost 6,180 USD and the swaps 7,738 USD. So the swaps were larger than all the fees. The number of re-centres in that test comes from a model without an upper limit. One pool lost more than its capital in the model and gave almost half of the loss. Limits: quotes, not fills. Two days, one size.

### token-transfer-fee

Some tokens on Solana (Token-2022) take a fee on each transfer, so also when a position opens and closes. Most simulators do not have it. For 247 real positions in ZEC-ZCAT, a pool whose token takes 3 % (300 bps), the real result was below the simulated one by a median of 270.5 bps of the position (mean 256.8, 5th percentile 579, 95th percentile 0). When we added the fee to the simulator the median difference was 0.000 bps. The size follows from the share of that token at the open and at the close. A balanced range has one half at the open and between 0 and 1 at the close, so it pays 0.5 to 1.5 times the fee. That range is geometry, and the median of 0.90 is measured. Data to 2026-11-22. Limit: one pool, one token.

### dlmm-one-bin-fill

We rebuilt 46 orders of 10 wallets, 500 to 5,000 USD each, in one bin of Meteora DLMM pools during bursts. The model fee divided by the claimed fee had a median of 0.407 (90 % interval 0.289 to 0.951). But the sum of the model fees was 1.43 times the sum of the claimed fees, because a few large orders were paid too much. One pool, DJT-SOL, was paid about 9 times too much. So the model is wrong in both directions and no factor repairs it. A later simulator with every bin did better on 1,320 positions in 17 pools (median 1.0000, sum of fees 0.976), but one pool failed and the test did not pass its own rule. Limits: a small sample of skilled wallets, in bursts only.

### dlmm-volume-counter

In 191 burst windows on Meteora DLMM, 2026-10-05 to 2026-11-01, we rebuilt the volume from the change of the fee counter and compared it with the swaps. The pooled ratio was 1.0856. It was 0.9867 when the variable part of the fee did not move and 1.0961 when it moved. The five-minute candles of the public API matched the swaps (1.0017). Limit: bursts only.

### raydium-cut-logs

Solana cuts long transaction logs. A decoder that reads swap events from the logs then loses swaps. On two Raydium pools the real result was 9.7 to 20 bps of the position above the simulated one, and 21 to 26 bps for positions that were open during a cut transaction. Orca pools showed no gap. Data to 2026-11-22. Limit: two pools.

### raydium-withdrawal-holds-fees

A Raydium CLMM withdrawal sends the liquidity and the open fees in one transfer. A decoder that adds the fee event to the transfer counts the fee twice. On 3,000 random positions the median error of the withdrawal was 7.89 bps. After the split it was 0.0001 bps. The error was in the data of the test described in docs/false-lead.md. We do not know how much of that false result it explains.

### meteora-fee-field

The pool API of Meteora gives the fields "fees" and "protocol_fees". We subtracted one from the other to get the share of the liquidity providers. That was wrong: "fees" is already their share. The old numbers were about 11 % too low. Checked against the chain in November 2026. Limit: an API can change.

### arb-guaranteed-price

A paper test traded the gap between a broker and Solana in tokenized US stocks, at 1,000 USD a trade. At the shown broker price the 48 hours from 2026-12-16 gave +159.04 USD (71 trades). At the price that the broker guarantees it gave +22.80 USD (14 trades). The next feed of 42 hours gave +32.18 and +5.34 USD. So 14 % to 17 % was left. The guaranteed price was about 10 bps worse in regular hours and 25 bps in the other sessions (38,508 readings). A comparison with public one-minute candles suggests that a fill lands 0.65 to 0.69 of the way to the guaranteed price. We planned with 0.5. Both are estimates, because nobody sent an order. The final test of two frozen days failed: see docs/last-idea.md and data/stock-gap/two-day-result.csv.

### arb-delay

In the test between a broker and Solana, a system that is 5 seconds late kept 0.90 of the profit at the shown price, and a system that is 30 seconds late kept 0.53 (four days of December 2026). In a second test, between a stock pool on Orca and its perp, one rule on one pool gave +10.18 USD at a delay of 2 slots, +9.14 at 5 seconds, +5.39 at 15 seconds and -8.43 at 60 seconds. That was 10 round trips, the best of 480 variants, and the same rule lost 4.15 USD on the next day. Limits: quotes and simulated trades, no real order.

### arb-capital

A price gap can go in both directions. A system must hold stock and cash on both venues before the gap opens. With a transfer time of 30 minutes, the total money was 9 to 28 times the size of one trade. The first version of our test counted 2 times. No design under about 4,100 USD of total money passed our choice rule. December 2026. Limit: a model of inventory, for one pair of venues.

### crowd-liquidity

These two rows are what-if values, not measurements. For a small share of the pool, fees fall as 1 divided by the liquidity: 25 % more liquidity leaves 0.80 of the fees and twice the liquidity leaves 0.50. We used them as a stress in our tests. One rule on DJT-USDC went from -361 USD to -871 USD over three weeks with 1.25 times the liquidity. What we did measure: in 7 pools, after an hour with 10 times the usual fees, the liquidity doubled within a day in 20 % to 50 % of the events in crowded pools and in none of the events in thin pools. A test on real swaps already holds the crowd that came. So do not add this scenario on top of a measured correction.

### unhedged-direction

In the week to 2026-11-24, 39 of 100 tokenized-stock pools ended above 0 with a fixed range and no hedge. With a hedge valued at perp prices 5 did. The gain without a hedge came from the direction of the stocks, not from the range. Simulated positions of 1,856 USD on real swaps. Limit: one week.

### short-window

We asked if a good pool stays good. On Meteora DLMM, a fixed range that passed a bar of 2 % a month in at least 2 of the last 3 weeks passed it in at least 3 of the next 4 weeks in 19.6 % of cases (interval 14.8 % to 24.3 %, 301 pools, 1,051 pool-weeks). With one case for each pool it was 13.3 %. In pools with a perp for a hedge it was 11.0 % (3.3 % to 19.6 %, 69 pools). A rule with no edge passes one week with a probability of 0.35 to 0.47, for the volatility that we saw. The weeks are simulated positions of 1,856 USD, not real ones. Study of 2026-11-22. Limit: one bar, one range type.

### your-own-numbers

Some lines are only arithmetic on the numbers that you give: re-centres times half of the position times your swap cost, the fixed cost for the days of the test, and all of capital_check and audit_test. No measurement of ours is in them. The formula for the best size is in mcp/src/core/capital_check.ts. The Sharpe formulas are from Bailey and López de Prado (2012, 2014) and are in mcp/src/core/stats.ts.

check_claim is arithmetic too, on the numbers that a post states. It does not check if those numbers are true. A post rounds its numbers, so a check breaks the claim only with a margin: wins, losses and counts move by 10 %, the win rate by 2 points, a daily limit gets one more day, and the claimed gain falls by 20 %, all in favor of the post. A price can jump past a target, and an account can be larger for a while, so the best trade gets 25 % on the target and 25 % on the account. If the post has two fair readings (percent of the trade or of all the money, with or without the stated leverage), the claim breaks only if it fails with each reading. We chose these margins. We did not measure them. The chance of luck is a binomial count. A rule with no edge wins just often enough to pay for its losses. Limits: it takes trades as independent and stakes as equal. The code is in mcp/src/core/check_claim.ts.

### lp-base-rates

We decoded each position that opened on Meteora DLMM, Orca Whirlpool and Raydium CLMM from 2026-06-01 to 2026-12-12. The table holds 13,370,347 closed positions. The result is what came out, tokens and fees, minus what went in, all at the prices of the close. Against the chain, 3,000 random positions on each venue passed the check with a median error of 0.000 bps (data/lp-vs-hold/truth.json). Network fees and rent are not in the result. 91 % of the positions are on Meteora. Positions that were still open on 2026-12-12 are out, and more of them were below holding, so long lives look better than they were. One wallet is not always one person. A cell needs 1,000 positions and 100 wallets, and no wallet may hold more than 25 % of it. Counts are rounded. More tables: data/lp-vs-hold/README.md.

## Attempts

Each paragraph is one idea that we tested. A failed test shows what happened in that sample. It does not prove that the idea never works.

### doge-sol-hedged-range

A range of 1 % each side of the price on Meteora, set each Monday, with a short hedge of both tokens. The rule is of 2026-11-21. It ran on live data without money from 2026-11-23 to 2026-12-21. At 10,000 USD the four weeks gave +4.35, +11.44, +3.93 and +5.21 % a month, and the bar was 2 %. So 4 of 4 weeks passed. After a server line of 70 USD a month and a euro hedge the values were +3.5, +10.6, +3.1 and +4.3 %. At 1,600 EUR they were +0.4, +7.9, +0.05 and +1.4 %. Three variants ran at different settings and 23 of 24 variant-weeks passed. Against it: a replay of six weeks before the live test (2026-09-14 to 2026-10-19) passed 2 of 6. Real liquidity providers who held for 3 days or more in those weeks lost 12.3 % a month (59 positions). The pool came from a search of at least 428 variants. The owner closed the project with a wrong summary of this line, "+3 USD in 48 hours", then read the full result and decided again to keep it closed. That was his decision, not a failed test. All values are estimates before tax. See docs/everything-we-tried.md#doge-sol.

### follow-persistent-lp-winners

We ranked operators in one period, took the top 10 % and compared them with similar operators in the next period. One group of nine passed the first test: narrow ranges on Orca and Raydium held for a day or more. Its lower bounds were +43.2 and +55.0 bps of the money a day (p 0.020). The same group failed in a second window. A review then found two faults. A position that was still open got its label from later events, and the Raydium decoder counted fees inside the withdrawal. We wrote the pass rule first and ran a clean test on an earlier period that nobody had read. The top 10 % held 82 operators and the lower bounds were -54.4 and -18.8. The program closed on 2026-12-13 after 396 registered variants. We do not know the share of each fault. The story is in docs/false-lead.md and the results are in data/persistence/.

### copy-lp-wallets-with-delay

We copied 220 entries of wallets that had won in DJT-USDC on Orca, at 1,856 USD for each copy. The mean copy lost 4.25 USD with no delay and 6.3 to 7.7 USD with a delay of 300 to 3,600 seconds. Against random entries in the same hours the leaders were at the 53rd percentile. The swaps cost 1,343 USD against +479 USD before costs. Rule of 2026-11-24, data to 2026-11-24. Limits: one pool, one group of leaders.

### copy-smart-token-wallets

We picked wallets with a good record in one period and read their token trades in the next, November 2026. The wallets made +6.2 % a trade. A copier who was 60 to 119 seconds late lost 15.2 % a trade (29 trades, interval -30.3 % to 0.0 %) and one who was an hour late lost 11.9 %. In a model with 50 EUR a trade, 1,600 EUR ended near 0. Limits: a small sample, prices from one-minute candles, no own copy run.

### smart-lp-flow-signal

We asked if the pools that 33 winning wallets enter do better than similar pools. In the first sample they did in 63.8 % of 235 cases, but the similar pools had the same fees and not the same size. On a fresh window with a match on size too, it was 55.8 % with a p value of 0.17. So the signal does not count. November 2026. Limits: 33 wallets and a short window.

### fee-minus-volatility-forecast

Each day a rule picked the pools with the best forecast of fees minus volatility cost. On history (2026-11-26 to 2026-11-29, 102 position-days) it gave +14.02 USD a position-day at 1,856 USD. That test had no swap at the re-centre. Live, 2026-12-01 to 2026-12-03, the version with swap costs gave -141.33 USD (59 position-days, 46 pools, median -25). The version without swaps gave +44.42 on the same days. The swaps were 7,738 USD against fees of 6,718 USD. Limits: two days. One pool lost more than its capital in the model. Without that pool the mean was -77.74 USD.

### enter-before-bursts

We gave the rule a perfect forecast: it entered 60 seconds before the first burst of each token-day. It still lost 1.02 to 2.36 USD for each burst, with upper 95 % bounds of -0.71 to -1.29 USD, on 701 and 605 token-days. The order was at most 1,000 USD. The median was near 100 USD, because the share of a bin was limited to 10 %. So no forecast of the start can repair this exit rule. Report of 2026-12-11, Meteora DLMM. Limits: one family of exits and one size rule.

### harvest-many-bursts

A rule entered every burst that passed a filter, over many Meteora pools. None of 54 settings ended above 0. The frozen setting lost 94.6 to 115.2 USD a month. With the searches before it, 783 variants were counted. Autumn 2026. Limits: Meteora only and small orders.

### gated-burst-entries

We tested 232 filters on the state of a pool at the start of a burst. A filter needed 30 entries on 14 days to count. The best had 12 entries on 9 days. So no filter could pass or fail. Autumn 2026, Meteora DLMM. The coverage of the data was 96.1 % and the rule asked for 98 %. Limit: the test had too little data to decide.

### range-orders-in-bursts

The rule moved a tight range with the price while volume was high. The best of 114 variants made +39 bps a cycle on the first half of the data. That gain came from one pool, DJT-SOL, where our fee model paid about 9 times the real fee. On the second half the rule lost 13 bps a cycle in 6 named pools and 112 bps in all pools. The deflated Sharpe probability was 0.005. 45 days of data to November 2026. Limit: a fill model, no real order.

### fee-jump-entry

A rule entered when the fees of an hour jumped and left when they fell. In 4 pools the chosen variant made +0.6 USD for each of 20 signals: fees +34.3, price and range -37.4, hedge +11.6, swaps -6.3, other costs -1.6. A portfolio that holds one position at a time could not take every signal. It made -47.1 USD a month, and -117.1 USD after a fixed cost of 70 USD. All 12 variants lost after the fixed cost. November 2026. Limits: 4 pools. The hourly rule could not react inside the hour.

### fee-regime-detector

On 4,427 Meteora pools a signal fired when the fees of a day were 1.5 times the median of 28 days. It was on one day after the start in 90 % of the high-fee periods. But only 33 % of the signals began a period of 7 days or more, and the bar was 50 %. November 2026. Limit: pool fees, not the result of a position.

### on-off-switch-for-a-range

We tested 33 pairs of a market signal and the edge of the next day, 101 variants in total, on the DOGE-SOL pool. On the second half of the data (2026-10-26 to 2026-11-21) the best pair had a z value of 1.95. The bar for 33 tests was 2.11. The fee level worked as a filter for quiet weeks, not as a timer. Limit: the test half had high fees almost every day.

### random-solana-pools

We drew 35 pools at random from Orca and Raydium with 100,000 USD or more and simulated 1,856 USD on every swap of the week to 2026-11-24. After all costs 2 pools were above 0 with a fixed range and 4 with a moving range. The first count of the fixed range was 4: the hedge of the quote token was too large. All passes were tokenized stocks, with the hedge valued at the pool price. Limit: one week.

### hedged-tokenized-stock-pools

We simulated a hedged position of 1,856 USD in each of the 100 stock pools of Raydium and Orca that had a perp, on every swap of the week to 2026-11-24. After all costs 5 pools were above 0 with a fixed range and 7 with a moving range. The sums were -5,331 and -19,765 USD. With the hedge valued at the pool price it looked like 21 and 23 pools. Limits: one week, one range width.

### top-stock-pools-live

We took the 8 best stock pools of the census and ran two frozen rules on a live feed for 48 hours from 2026-11-25. The group lost 98.55 USD with a fixed range and 12.81 USD with a moving range. One pool passed one rule with +86.66 USD. Later windows of the same rule lost. Limit: 48 hours.

### moving-range-stock-final

The rule moved a hedged range with the price. NVDAB-USDT on PancakeSwap made +11.51 USD in a first window of 48 hours. In the frozen window from 2026-11-30 to 2026-12-02 it lost 13.90 USD and SPCXx-USDC lost 16.94 USD. Limits: two pools, one window for each.

### hedge-sized-at-perp

The idea came from the hedge-price result: size the hedge at the perp price, not at the pool price. In the test half (3.5 days to 2026-11-24, 81 stock pools and 13 crypto pools) the median pool lost 2.1 to 2.3 USD more with a fixed range and 10.3 to 14.9 USD more with a moving range. 43 variants. Limit: a few days.

### react-in-seconds

We tested a moving range with checks at 1, 5, 15, 30, 60 and 300 seconds on six pools. 15 seconds was best on the earlier weeks. On later weeks of the same pools it lost 57 USD a month at 1,856 USD, and on 34 random pools 591 USD a month. No speed was better than a check each 300 seconds. November 2026. Limit: the pools that were above 0 were above 0 at each speed, so the speed does not explain them.

### recentre-every-five-minutes

A rule moved a range on DJT-USDC (Orca) at checks of 5 minutes. A replay of earlier weeks looked strong. In the live window of 48 hours from 2026-11-23 it lost 238.63 USD with a swap at each move and 21.22 USD without. With 198 to 391 variants behind it the deflated Sharpe probability was 0.13 to 0.09. Limit: one pool.

### rotate-between-pools

A paper line held the Meteora pools with a fresh fee jump and changed them by a fixed rule. In the 48 hours from 2026-11-23 it lost 355.18 USD on a base of 6,992 USD. Limit: a short window. The first plan was longer.

### pool-against-perp-arbitrage

A rule traded a stock pool toward the perp price when the gap was larger than the costs. The best of 480 variants made +10.18 USD after costs on one Orca pool in 22 hours of test data, with 10 round trips. On the next 24 hours, 2026-11-25 to 2026-11-26, it lost 4.15 USD with 2 round trips. The gaps closed in about a minute and more than 200 signers closed them. Limit: few trades.

### order-book-market-making

We simulated a small market maker on the order books of Manifest with 156 variants. In the 48-hour test to 2026-11-24 the chosen variant lost 41.91 and 62.60 USD on the two SOL-USDC books. The median spreads were 255 and 787 bps and one maker took 99.4 % of the volume. The training day was a weekend with almost no trades, so the choice of the variant was weak. Limit: a queue model, no real order.

### random-pumpswap-pools

We drew 36 PumpSwap pools at random and held 1,856 USD in each for 48 hours to 2026-11-24. Six ended above 0 and the mean was -102.9 USD. The median pool paid 22.8 USD to enter, 22.3 USD to leave and earned 0.33 USD of fees. Limit: 48 hours.

### random-base-pools

We drew 40 pools at random from Base, 32 of them outside the euro group, and simulated 1,856 USD on every swap of the week to 2026-11-24. Four pools were above 0 with a fixed range and none with a moving range. Rewards from staking gave about the same as the fees. Limit: one week in which ETH fell 7 %.

### random-bsc-pools

We drew 35 pools at random from BSC and simulated 1,856 USD for the week to 2026-11-25. One pool was above 0 with a fixed range and 2 of 24 with a moving range. A first count of 3 had a hedge that was too large. Limit: one week.

### launch-pool-lp

Three studies of November 2026. The median position in a new pool ended 38 % below holding SOL after 7 days. The best of 8 rules for the first hour lost 19.2 % a trade (281 trades). All 30 rules that entered after 24 or 72 hours lost on the test half. 90 % to 96 % of the small pools were dead after 14 to 20 days. In 25 pools real wallets that held for about an hour earned 44 to 99 bps before costs. Limits: a model of fills and one season.

### new-stock-token-pools

Four rules entered new pools of stock tokens at 2,000 USD each. On September and October 2026 they made 3,000 to 14,000 USD. On the holdout, 2026-11-01 to 2026-12-12, all four lost: 67 to 193 USD with tokens that were held before, without the cost to get them, and 304 to 1,128 USD with tokens from the pool. 62 Raydium pools could be read. 37 variants. Limit: 13 to 19 entries for each rule.

### broker-chain-stock-gap

A stock token on Solana and the stock at a broker can differ for seconds. A paper bot at 1,000 USD a trade made +159.04 USD in the 48 hours from 2026-12-16 at the shown broker price and +22.80 USD at the guaranteed price. The next 42 hours gave +32.18 and +5.34. Then we froze 96 recipes with real inventory. On the two days from 2026-12-21 the choice for 10,000 USD made +6.21 USD with 6 trades in one ticker, and -1.74 USD without it. The rule asked for 10 trades. The story is in docs/last-idea.md, the rule in docs/rules/stock-gap-curve.md and the result in data/stock-gap/two-day-result.csv.

### chain-perp-stock-gap

A paper bot took the token on Solana and the opposite side on the perp when the gap passed a level. At trade sizes of 250 to 1,000 USD it lost 647 to 1,513 USD in the 48 hours from 2026-12-16 and 1,329 to 4,374 USD in the next 42 hours. Limit: one week.

### liquidity-after-earnings

The rule entered the largest pool of a stock after its scheduled earnings and held for 48 hours. It was chosen on 15 events and judged on 12 events of October and November 2026. The mean window lost 30.98 USD and 3 of 12 were above 0. Limit: one earnings season.

### new-incentive-campaigns

A rule entered new reward campaigns on stable and euro pairs on the first day. The 90 test days to 2026-11-30 had 16 new campaigns and the rule took 3. The book lost 209.83 USD with a fixed cost of 70 USD a month. With 13 USD a month it made +45.52 USD, from two euro-dollar trades. Without the larger one it was -3.76 USD. Limit: three trades.

### pairs-without-a-hedge

We tested 37 pools with related tokens for the week to 2026-11-24 at 1,856 USD. None of 12 dollar pairs paid the fixed cost of 70 USD a month. Pairs of SOL and staked SOL made 0.45 USD a week more than SOL, but the staked token alone made 1.3 to 1.7 USD more. Limits: one week and one size.

### flow-toxicity-filter

We measured the price move after each swap in seven pools and asked if it predicts the LP result of the next day. On 98 test days the rank correlation was +0.10 with a p value of 0.17. November 2026. Limits: seven pools and daily steps.

### crash-filter-for-pools

A model forecast large falls of a token with an AUC of 0.808. A hedged range on the pools that it left lost 54.3 USD for each 48-hour block of the holdout. The live window from 2026-11-26 to 2026-11-28 made +7.03 USD on 6 pools. The rule asked for both, so it did not pass. Limits: a short holdout and one live window.

### compute-price-prediction-market

The idea was that a prediction market on a monthly GPU price index reacts late to the daily value. In the window from 2026-11-26 to 2026-11-28 only one usable event happened and the plan asked for two. That one moved the other way. So the test has no answer. Limit: the month in which the index settles was not tested.

### funding-basis

We computed the income of long BTC and ETH with a short perp at 2 times leverage from the published funding history. The last year gave 3.7 % in dollars before the euro hedge. The full history gave about 8.8 %. The bar for this risk was 8.045 % a year in euros. Study of November 2026. Limit: past funding rates, no live run.

### hedged-perp-exchange-pool

A paper line held the pool token of a Solana perp exchange and shorted its coins once a day. The 30 days to 2026-12-22 gave -2.0 % a year in euros. Past data gave 7.9 % in dollars for one weak year and more for 2024. The bar was 8.045 %. Limit: 30 days of live paper.

### lending-rotation

A paper line moved 10,000 USD to the lending pool with the best rate after costs. The 30 days to 2026-12-22 gave +4.8 % a year in euros with all pools and +0.7 % with only the large ones. The bars were 8.05 % and 5.05 %. Limit: 30 days in a period of low rates.

### leveraged-stable-loops

We computed loops of 3 to 5 times on a yield stablecoin from past supply and borrow rates. They gave 5.5 % to 6.8 % a year in dollars before the euro hedge. The bar for this risk was 8.045 %. Study of November 2026. Limit: past rates, and no test of a loss of the peg.

### option-selling

We replayed monthly option selling on past prices. The rule fixed in advance, monthly ETH puts with cash behind them, gave 6.1 % a year in euros before tax. Its largest fall was 49.5 %. With another reading of the option delta it gave 3.1 %. The best of 24 variants gave 13.0 %, but its deflated Sharpe probability was 0.67. November 2026. Limit: past prices and assumed spreads.

### stable-pool-with-rewards

A paper line held a stablecoin pool with a reward program for the 30 days to 2026-12-22, with a euro hedge. 50,000 USD gave +9.15 % a year and passed the bar of 8.05 %. 10,000 USD gave +5.07 % and failed. The low end of the estimate for the large size was 7.5 %. Most of the yield came from rewards in short rounds. The last round that we saw ended on 2026-12-22. See docs/everything-we-tried.md#mento. Limit: 30 days.

### depeg-discounts

We replayed purchases at a discount on past events in which a stablecoin lost its peg. The chosen rule added about 2.0 % a year on 10,000 USD. One trade made 82 % of the profit, and 312 settings were tried. November 2026. Limit: few events, and coins that failed for ever are rare in the data.

### prediction-market-rewards

We compared the published liquidity rewards of 51 long-dated prediction markets with the loss of a simple quote rule in our own fill model. The loss was larger in 47 of 51. November 2026. Limit: one simple rule, no live quotes.

### stable-pair-tight-range

We computed the income of a range of 0.05 % each side on a stable pair of Uniswap v4 from the fee counters on the chain. It gave +5.1 % a year with an error of 3.2 points, and 2.0 % without its best day. After the euro hedge it was under its bar. November 2026. Limit: a very small position, so no dilution.
