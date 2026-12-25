# Seat 1 capital curve: pre-registration (2026-12-19)

> Public edition of an internal file, written on 2026-12-19 and amended on 2026-12-20, before the forward days. Names, server names and internal links are removed. The rules and the numbers are not changed. File paths are changed, and some files that the text names are not public. The commits that prove the dates are in the private repo. One exception: Amendment 2 gives ratios in place of three recorded quotes, because the terms of the quote API do not let us share them. "Dato" means measured or read. "Estimación" means a model or a judgement. Codes such as D131 or F10 point to the internal decision log.

Status: method fixed and committed on 2026-12-19, before any curve number was computed. Plan: 2026-12-19-seat1-curve-plan.md. Two blind designs are the source: Fable 5.2 (design-fable/DESIGN.md) and Gemini Neon (design-neon/DESIGN.md). Where they differ, this text decides and section 10 says which one won. A change after this commit is post-hoc: it gets a dated amendment and adds to the trial count. Paper only. Every result is an estimación from quotes.

Disclosure: the days 2026-12-16 → 12-19 were read by the feed results and the cost study. The v0 curve on them is reported, not blind. The first blind days start on 2026-12-21.

## 1. Data and days

- Data: the `lp-gaplive` recorder files. Tool: `code/stock_gap/seat1_curve.py` (pure function of config and data, Python stdlib).
- Market day d = [d 01:00 UTC, d+1 01:00 UTC), Monday to Friday. Weekends are dropped. A day with a recorder gap above 2 h is dropped. Half days and holidays are flagged.
- Events: rows of `triggers-*`, and of `striggers-*` for trade sizes of 100 USD or less. A ticker counts as 0 if it is GPRO or if its broker `est` is under 5 USD (cent rounding).

## 2. One trade

For a trigger of direction d and a trade size q:

- Probes: D = the k = 0 probe (decision), F = the k = 5 probe (fill). A small trigger has one probe: D = F, and its gap is multiplied by 0.90.
- Token price at q on a probe: the recorded Jupiter quote if one exists (mark **M**). If not: the least-squares line of executable price per share against size through the recorded sizes of that probe, with a slope that never makes a larger trade better (mark **X**). Two recorded sizes at least, else a miss.
- Shares: sh = q ÷ token price. Outside the session `US_EQUITIES_REGULAR`: sh = floor(sh). A miss if sh = 0 or sh × price < 1 USD.
- Broker: `est` and `px` of the recorded quote at q on that probe, or of the nearest recorded size (the buffer has no size term, dato). Fill = est + f × (px − est). A miss if no usable quote (`st` 200, `est` and `px` present, `avail` not false).
- Gap per share = d × (token price − fill).
- Gate, on D with f = 0.5 (the bot does not know f): gate = sh × gap − 0.06 − 0.50 ÷ k (lean: k = 1). The trade is taken if gate > 0 and the inventory holds (section 3).
- Result, on F at the scenario f: sh × gap − 0.06 USD of gas. The mark of the trade is the mark of the F token price.

## 3. Inventory and refills

- A recipe is (q, n, k): trade size, number of tickers, depth. One lot = 1.05 × q ÷ P0 shares, P0 = the first stock price of the ticker in the snaps of the window.
- Depth k = 1 or 3: k lots of tokens on Solana and k lots of shares at the broker for each ticker. Cash on each venue: ⌈n ÷ 2⌉ × k × q.
- Lean: one lot on one side only, the side of the ticker's majority direction on the training days, and q of cash for each ticker on the other venue.
- A trade moves sh shares from one venue to the other and the cash the other way. Direction +1 needs the tokens on Solana and the cash at the broker. Direction −1 needs the shares at the broker and the cash on Solana.
- Refill: when a side of a ticker holds less than one lot and no transfer of that ticker is in flight, a transfer restores the k : k split. When the cash of a venue is under q and no cash transfer is in flight, a transfer makes the two venues equal. Lean: a trade that passes the gate and lacks stock orders the move of all the stock of that ticker.
- Transfer costs: 0.50 USD when shares go to Solana (mint), 0.50 USD when cash goes to Solana, 0.001 USD for each deposit. A transfer is not usable for the delay R.
- Capital need K = stock + cash: 2.05 × n × q (lean), or 2.1 × n × k × q + 2 × ⌈n ÷ 2⌉ × k × q. Hedged arm: K + stock ÷ 3.
- A window starts from the start inventory.

## 4. Search space: 96 recipes = 96 trials

- q: 25, 50, 100, 250, 500, 1,000, 2,000, 4,000 USD. n: 1, 2, 4, 8. k: lean, 1, 3.
- Tickers are not searched. For each q: rank the tickers by their training net at f = 0.69 with no inventory limit. A ticker needs a gate pass on two training days or more. The recipe takes the top n (fewer if fewer qualify).
- Capitals C: 50, 150, 300, 500, 1,000, 2,000, 5,000, 10,000, 20,000 USD. Arms: unhedged, hedged. For each C and arm, the choice is the recipe with K ≤ C and the highest central training net (section 6). Ties go to the smaller K. If no recipe fits, or the best training net is 0 or less, the choice is cash (0).
- Hedged arm: the same simulation plus a 1 : 1 short at 3×: spread 0.65 % of the stock a month, taker 0.9 bp a side once a month, funding 0, margin = stock ÷ 3.
- Scenarios re-score the chosen recipe. They never choose again.

## 5. Train and test

- v0: train = market days 12-16 and 12-17, test = 12-18. Reported, not blind.
- Forward from 2026-12-21: at each market-day close, (a) the curve frozen one day before is scored on the new day; (b) the curve is refitted on all market days so far and committed as `curve-<day>.json` before the next day's data are read.
- Depth factor c_q for an unrecorded size: median(measured shortfall ÷ line shortfall) over the new days. Old-day X values use c_q × the line. In v0, c_q = 1.
- Verdict (D72, D74, D75): each frozen curve is judged on its next two market days only. A capital passes if its summed test net is above 0 with 10 trades or more and stays above 0 without its best ticker. Later days are reported.

## 6. Central case and band

| Input | Pessimistic | Central | Optimistic |
|---|---|---|---|
| f | 0.69 | 0.5 | 0.35 |
| Refill delay R | 1 day | 1 hour | 15 minutes |
| Fill probe | k = 30 | k = 5 | k = 5 |
| Server, USD a month | 13 | 13 | 5 |
| Day | worst test day | mean | best test day |
| Hedge spread and funding a month | 0.72 %, 0 | 0.65 %, 0 | 0.57 %, +0.44 % |
| c_q | p90 | median | p10 |

- Month = mean test-day net × 21 − server. Band = one all-pessimistic run and one all-optimistic run of the fixed choice.
- Unhedged arm: the low end also subtracts one sigma of the monthly move of the stock (60 daily closes).
- Headline arm at each capital: the arm with the higher low end.

## 7. Outputs

- T1 curve: capital, arm, recipe, tickers, K, trades a day, net USD a month (low, central, high), % a month on C, mark M or X, training net, test days, and net − 0.254 % × C (a one-year government bill, reference only).
- T2 cost split per capital: gap, broker slide, gas, refills, server, hedge, and misses by cause (gate, stock, cash, whole share, no quote).
- T3 sensitivity: one input at a time from pessimistic to optimistic, the others central: swing in USD a month at the best capital and shift of the break-even capital. The rank decides what a real test must measure first.
- T4 forward log. T5 registry of the 96 recipes (K, training net, test net).
- Break-even capital: the lowest grid capital with a test central net above 0. Robust break-even: the same for the low end. "None on the grid" is a valid answer.
- Best capital: the highest test central net in USD a month. A smaller capital within 10 % of it wins. The capital with the highest % a month is printed next to it.
- The best recipe of the test at each capital is printed only as "oracle, upper bound".

## 8. Honesty devices

- The headline is the out-of-sample net of the choice made on training days.
- Over the 18 points: the share where the chosen recipe ranks below the test median of the feasible recipes (no skill = 0.5).
- From 6 forward days: PBO. From 10: DSR and MinTRL with N = the registry count (`quant-methods/scripts/quantstats.py`).
- Truncation test: with the data cut after day D−1, the curve frozen for D does not change.

## 9. What a real test must give

- f_j = (fill − est) ÷ (px − est) per fill, on trades that the rule triggers (a trigger often means a stale `est`, so a fill at a random time measures another f). Ask: 100 triggered fills outside regular hours on tickers of 40 USD or more, with one early read fixed at N = 30. A 95 % half-width of 0.10 needs 32–96 fills (estimación).
- Also as datos: the refill time, the fees, the reject rate, the whole-share rule.
- It cannot give the day-to-day edge, depth at sizes not traded, or a monthly result.

## 10. Choices between the two designs

- From Fable: recipes that do not depend on capital (96 trials), the decision on k = 0 and the fill on k = 5, the per-probe line for unrecorded sizes, the corner band, the 01:00 UTC market day.
- From Neon: the government bill reference column, the flags for half days and holidays, the misses by cause, the note that the hedge is a standing position because a trade keeps the share count.
- Not taken: Neon's capital-dependent size window and its root-sum-square band (more parameters); a search over the hedge (the search always drops it); any use of the Jupiter impact field.

## 11. Checklist (quant-methods)

1. Data: recorder files by UTC day; universe fixed on 2026-12-15 (47 tickers); missing probes, quotes and days are counted. No real fill supports the fill model.
2. Look-ahead: the decision reads the k = 0 probe, the result a later probe; fits use earlier days only; the truncation test checks it.
3. Purging: trades are intraday; walk-forward by market day; each window starts from the start inventory.
4. Multiple testing: 96 recipes in a registry, 18 choices, scenarios never re-select; devices of section 8.
5. Track record: MinTRL from the forward daily nets from day 10. Before that a pass is a screen only (D75).
6. Costs: sections 2, 3, 4 and 6. Taxes are out (owner's choice). T2 prints costs ÷ gross.
7. Sizing: the size is the output (D106, D107). Hedge at 3× only.
8. Kill: a day with a recorder gap above 2 h is dropped; two judged windows in a row with no capital above 0 close the curve and the owner decides; a hand change is post-hoc.
9. Pre-registration: this file, committed before the first run.
10. Golden: one hand case per cost line in the unit tests; the v0 output is stored with the data hash.

## Amendment 1 (2026-12-19, post-hoc, before any curve is reported)

Two blind builds of this method (Opus, Composer) gave different numbers on v0: 0 of 96 recipes were identical. Two reviewers (Grok, with traces and a hand check; Gemini Neon, by text and code) found the causes: sentences of this text that allow two readings, and bugs, most of them in the Composer build. Evidence: 2026-12-19-seat1-curve/ (`build-opus-v0/`, `build-composer-v0/`, `review-grok/`, `review-neon/`).

Disclosure: Claude read the v0 numbers of both builds before this amendment. Each reading below was chosen on the text or on method grounds (fewer free values, no look-ahead, agreement with the rest of the text), as Neon proposed without a view on the result. Items 1 and 4 take the reading with the lower v0 result. v0 was never blind. The trial count stays 96 recipes; the readings not taken are listed so that a later reader can count them as one more family.

1. Ticker qualification is done once per q, with the gate at k = 1 and no inventory limit. (Not taken: per depth, which admits more tickers at k = 3.)
2. If m tickers qualify and m < n, m replaces n in the start inventory, the cash, K and the hedge stock. With m = 0 the recipe does not exist.
3. Transfer fees: 0.50 USD for a transfer to Solana (shares or cash), 0.001 USD for a transfer to the broker. Never both on one transfer. The fee is charged when the transfer is sent. A transfer leaves the source at once and is usable at the target after R.
4. Lean. The start side is the majority direction of the ticker's k = 1 gate passes on the training days (a tie goes to +1). The cash rule of §3 ("a transfer makes the two venues equal") does not apply to lean. A lean stock move also sends q of cash the other way. (Not taken: the majority direction of all triggers.)
5. A capital with the choice "cash" has a month of 0: no server runs.
6. The choice at each capital uses the training month: mean training-day net × 21 − 13 USD, and for the hedged arm also minus the central hedge month. The choice is cash if that value is 0 or less.
7. Each market day is its own window from the start inventory, with P0 from the snaps of that day. The training net is the sum of the day nets.
8. Order of the checks on a trigger: usable D quote, gate, usable F quote (an F `est` under 5 USD is a miss), whole share, stock, cash. A small trigger is read only for q of 100 USD or less. The stock and the cash are checked at the time of the F probe, when the order fills.
9. Depth factor. For an unrecorded size q on an old day, ref = the nearest size of 250–1,000 USD. On the new days: c_q = median over the probes that hold q and 250–1,000 of (quote(q) − quote(ref)) ÷ (line(q) − line(ref)), where the line goes through 250–1,000 only. Old-day price at q = line(ref) + c_q × (line(q) − line(ref)). In v0, c_q = 1.

The base build is the Opus one. It gets these items and the fixes of the two reviews, then moves to `code/stock_gap/seat1_curve.py`.

## Amendment 2 (2026-12-19, post-hoc, after the v0 curve was computed)

A descriptive table next to v0 showed one impossible number: a buy of 25 USD of CBRS on 2026-12-18 with a result of 27 USD. Cause: in a thin pool the two recorded quotes (the price a share for 500 USD was about 1.6 times the price for 250 USD) give a steep line, and §2 let that line price a 25 USD trade at about half of the pool mid. The check of the line in the design covered sizes inside 250–1,000 USD only.

1. Below the smallest recorded size of a probe, the price is never more than 20 bps better than the quote at that size. (The smoke run of the extended recorder measured 0–20 bps between 50 and 250 USD; the Neon design had this cap.)
2. Above the largest recorded size, the price is never better than the last recorded segment continued.

Disclosure: this changes no v0 curve point and no recipe row (checked: the two v0 outputs are identical), because no recipe with an unrecorded size exists in v0. It changes the X rows of the descriptive table only. It adds no trial.

## Amendment 3 (2026-12-20, before any forward day exists)

Written on Sunday 2026-12-20. The first forward market day starts on 2026-12-21 at 01:00 UTC, so no forward number existed. The commit time proves the order. Claude wrote this text alone, without the two-model review of Amendment 1. It adds no recipe and no trial. It fixes the readings that the forward tool `code/stock_gap/seat1_forward.py` needs, and it records one reader fix.

1. First frozen curve. Section 5 names no curve for the close of 12-18. The tool freezes `2026-12-19-seat1-curve/forward/curve-2026-12-18.json`: the fit on the market days 12-16, 12-17 and 12-18 with c_q = 1 and no test day. Its two test days are 12-21 and 12-22. v0 (the fit on 12-16 and 12-17) stays reported and is not judged. (Not taken: v0 as the first frozen curve. Its first test day, 12-18, was read before.)
2. Summed test net of the verdict = the sum of the central day nets of the frozen choice on its two test days − (2 ÷ 21) × (13 USD of server + the central hedge month in the hedged arm). (Not taken: the day nets with no server and no hedge share. That reading is easier to pass, and D72 counts the infrastructure line.)
3. "Without its best ticker" = that net minus the summed trade nets of the ticker with the highest sum on the two days. The window is not simulated again. A choice with one ticker cannot pass this test.
4. Trades = the trades of the central run on the two days. A choice of cash does not pass. One test day gives no verdict.
5. Calendar. A US market holiday is dropped like a weekend: 2026-12-25 and 2027-01-01. A half day (2026-12-24) stays and the reading flags it. The two test days of a curve are the next two market days that are not dropped (weekend, holiday, recorder gap above 2 h).
6. c_q of a frozen curve = the estimate on the forward days up to its freeze day. The curve of 12-18 has none, so it keeps c_q = 1. The score of a curve never uses a c_q from its test days. (Section 5 says "over the new days". This is the reading with no look-ahead.) The size 25 USD gets no c_q, because no probe holds 25 USD and 250–1,000 USD together. It keeps 1 with the cap of Amendment 2.
7. Order. The step of day D reads no row at or after D+1 01:00 UTC: the loader cuts there. So a late step gives the same files. The steps run in day order: a step stops if the curve of the market day before is not committed.
8. Reader fix. The recorder writes the one probe of a small trigger to `sprobes-*` with k = 5. The tool of 2026-12-19 read `probes-*` only and looked for k = 0. Every small trigger would have been a miss on the forward days, and the sizes of 100 USD or less would have shown no trade for a reader reason. Fixed with a test before any forward day. v0 does not change: its output is byte-identical, and the v0 days hold no small trigger. Format check on the files of Saturday 2026-12-19 (a dropped day; counts only, no net was read): 56 small triggers and 56 small probes read with a measured price; 298 k = 5 probes hold the sizes 50, 100, 2,000 and 4,000 (the extended recorder started at 21:46 UTC). Erratum 2026-12-20 (Amendment 4 item 3): the count is 297, and "the files of Saturday" means the market day 2026-12-19 (01:00 UTC to 01:00 UTC).
9. Files. For each market day D: `forward/curve-<D>.json` (the refit, frozen), `forward/score-<D>.json` (the curves frozen on the one or two market days before, on their test days up to D) and `forward/<D>.md` (the tables). The output is deterministic and no model writes it. A file is written once. Claude writes the reading in a later commit.

## Amendment 4 (2026-12-20, before any forward day exists)

Written on Sunday 2026-12-20 after the two-model review of Amendment 3 and of the forward tool. The first forward market day starts on 2026-12-21 at 01:00 UTC, so no forward number existed. The commit time proves the order. Grok 4.7 and Gemini Neon reviewed blind, each alone: `2026-12-19-seat1-curve/review-a3-grok/REPORT.md` (it ran the tools and the tests) and `2026-12-19-seat1-curve/review-a3-neon/REPORT.md` (it read the code and computed by hand; it ran nothing). The task text is `2026-12-19-seat1-curve/REVIEW_A3_TASK.md`. Claude checked each finding against the code before a change. This amendment adds no recipe and no trial. The curve of 12-18 does not change.

1. The frozen choice is enforced (both reviews). The step computes the fit of P again and compares it with the committed `curve-<P>.json`: the choice at each capital (recipe, tickers, K), each recipe row, the lean side and the stock of each recipe, and the c_q table. On any difference the step stops and writes nothing. Before, it scored its own refit and printed a warning. A frozen file now holds `sides`. The sides of the curve of 12-18 are in `forward/sides-2026-12-18.json`, written by a refit that equals the committed file: that file is not rewritten.
2. Host wrapper and writes (both reviews). `seat1_forward.sh` takes a lock, removes its worktree and output folder on any exit, aborts a failed rebase, and does not replace a committed file. The tool writes each file whole (a temporary file, then a rename) and writes `curve-<D>.json` last.
3. Erratum of Amendment 3 item 8 (Grok): 297 probes, not 298. "The files of Saturday 2026-12-19" means the market day 2026-12-19. Counts only: no result changes.
4. c_q scenarios (Neon). Above the recorded sizes a larger c_q is a worse price: pessimistic = p90, optimistic = p10, as before. Below the recorded sizes a larger c_q is a better price, so the two change places: pessimistic = p10, optimistic = p90. The tool of Amendment 1 used p90 as pessimistic at every size. A percentile is the sorted value at index ⌈p × n⌉ − 1. c_q applies to every probe that does not hold q, on any day ("old-day" in Amendment 1 item 9 was too narrow). The curve of 12-18 has c_q = 1, so it does not change. (Not taken: a floor of 0 on c_q. A negative value is a measurement: the small size was worse than 250 USD.)
5. Broker quote of a probe (Neon): the quote at q, or at the nearest size that the probe holds, of any size. The tool looked only at 250–1,000 USD, so a small probe whose quote at q failed read no quote. On a probe of 250–1,000 USD nothing changes: v0 is byte-identical.
6. Reader (Neon). A recorder file is read to its last complete row, also while the recorder appends to it. A damaged row in the middle of a file is skipped and the file is named in `damaged_members` of the output. Before, the last hour of a day (00:00–01:00 UTC of D+1, in a file that is still open) could stop the step with an error.
7. Calendar (both reviews). 2027-01-18 and 2027-02-15 are added to the holidays. The list ends on 2027-02-28: the step refuses a later day until the list is extended. The table flags the half day 2026-12-24; the day stays.
8. Order (Neon). The step also stops when D is a dropped day and the curve of the market day before is not committed. A dropped day writes `curve-<D>.json` with `dropped: true` and the table, and no score file.
9. Verdict readings (Neon). The trade net of a ticker = Σ (sh × gap − 0.06 USD) over its trades. Transfer fees stay in the net and belong to no ticker, so "without its best ticker" removes trade nets only. (Not taken: a rule on the best single trade. Nine trades on one ticker and one on a second can pass items 3 and 4. The score file holds the trades and the net of each ticker, and the reading shows them.)
10. Data hash (Neon). `data_sha256` covers the complete recorder files dated up to D. The rows of 00:00–01:00 UTC of D+1 are read and are not in the hash, because that file is not complete at the step. Not changed.
11. Not taken (Neon): a search of the sizes under 250 USD for the token line. The line uses 250–1,000 USD only (Amendment 1 item 9). A small probe with no token quote at q stays a miss.
12. Disclosure (Neon). Item 1 of Amendment 3 is the only item that makes a pass easier. Every active row of v0 holds one ticker (6 rows, RBLX), so v0 cannot pass item 3. The curve of 12-18 holds two tickers in 5 of its 8 active rows (BOT, RBLX). The reason of item 1 stays: 12-18, the first test day of v0, was read before.
13. Checks after the changes (dato): v0 is byte-identical; the refit of 12-18 equals the committed curve under the comparison of item 1; a rehearsal on old days (freeze 12-17, score 12-18) matches; `test_seat1_forward.py` 19 tests and `test_seat1_curve.py` 39 tests pass.
