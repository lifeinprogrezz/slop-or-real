# Red team: PRO-7 final report draft, kill table and place rows

> Public edition of an internal file, written on 2026-12-12 by the red-team agent. Names, server names and internal links are removed. The rules and the numbers are not changed. File paths are changed, and some files that the text names are not public. The commits that prove the dates are in the private repo. The code here is the version after the fixes, so finding F1 no longer shows in it, and `data/persistence/test-1.json` is the run after the fix of F1. "Dato" means measured or read. "Estimación" means a model or a judgement. Codes such as D131 or F10 point to the internal decision log.

Checked: 2026-12-12, about 19:55–20:40 UTC, read-only.
Draft: `internal: 2026-12-13-pro7-final-report.md` at `69a7d6fb` (after `git pull`).
Server reads: `ssh`, data root `DATA/`, `sha256sum`, `ls`, and Python that reads JSON only. Scripts were sent on stdin. Nothing was written on the server or in the repo. No broker, Helius or fetch call.

Severity scale: wrong verdict / wrong number / wrong hash / missing label / cosmetic.

**Summary: no wrong verdict and no wrong hash.** Every kill-table count, bound and level matches its source report and its output file. Every place row matches `e36/place/inputs.json`. All 18 hashes in §12 match. M_trials 218 matches the registry. The early-end verdict follows from the rows under the readings that the program adopted. There are 11 findings: 5 wrong numbers or unsupported claims, 4 missing labels and 2 cosmetic groups.

---

## Findings

### F1. K4 ran 9,999 bootstrap resamples, not the 99,999 that the pre-registration requires. Severity: missing label (an undisclosed deviation). The source report has a wrong number.

- Row: §3 kill table, K4.
- Claim. The final report gives no resample count for K4. Its source `2026-12-10-e37-null.md` says: "Upper bound = the larger of the pair bootstrap (99,999 resamples, object id `K4|<style>|<origin>|key1`)".
- Rule. `2026-12-08-e37-prereg.md` line 167 says "pair bootstrap (9,999 resamples, 99,999 for K4 …)". `2026-12-08-e37-push1-inputs.md` lines 112 and 245 say the same.
- Evidence (file). `census/null/e37-null.json` (SHA-256 `b9540589…`, matches): every `styles.<S>.<origin>.k4` object has `"resamples": 9999` (S3 A, S3 B, S4 A, S4 B, S4 C).
- Cause in code. `code/persistence/null.py` line 35 defines `KILL_RESAMPLES = 99_999`, but no code uses it. `run()` (line 108) defaults to `resamples=RESAMPLES` (9,999). `null_run.py` line 155 calls `N.run(..., kill_level=level)` without `resamples`. The docstring (lines 110–111) says that the K4 run uses `KILL_RESAMPLES`, but the code does not do this.
- Effect. None on the verdict. The K4 upper bounds are 289.5–2,402.2. The Student-t bounds alone are 282.2–2,366.5 (file), all far above 0. Fix: add a dated erratum to the E37 null report, add a deviation row in §9 of the final report, and give the resample count in note 2 of §3.

### F2. F1: "the count that a decisive test needs" is wrong. Severity: wrong number (estimación).

- Row: §5.1, F1: "A decisive search needs features on 98 % of the windows, about 350 more of the 18,594 (estimación)".
- Evidence. `e39/search.json` (`8c94832e…`, matches): `windows` 18,594, `with_crossing` 17,881, `full` 17,875, `share_of_crossing` 0.99966. A window with no crossing has no features. Under the reading of E39-N26 that was used (the base counts the 713 no-crossing windows, `progress/rules.md` line 283), the coverage cannot pass 17,881 ÷ 18,594 = 96.17 %. So no feature work can find "350 more" windows.
- The count that binds is the gate eligibility rule: a gate needs 30 or more entered windows on 14 or more days. The best gate of the reported runs has 12 windows on 9 days (`2026-12-10-e39-gate1-bracket.md` §5 item 2). All 13 entered windows of the search weeks come from one ranked operator (`progress/rules.md` item 18).
- Effect. None on the verdict: the reported runs show 0 eligible gates of 232 in every form, so F1 has no contender under either reading of E39-N26. The decisive-count sentence must change.

### F3. F3: "at which capital" names the wrong quantity. Severity: wrong number (wrong label of a size).

- Row: §5.1, F3: "So the median capital L is about 600–970 USD at `s_max` = 0.10 (estimación)".
- Rule. `2026-12-08-e40-prereg.md` line 104: "Order size: min(`l_ref`, `s_max` ÷ (1 − `s_max`) × L). `l_ref` = 1,000 USD. L is the other liquidity of the bin at the entry state". The same holds in E36 §4.2 item 3.
- Arithmetic. 9 × 66 = 594 and 9 × 108 = 972. So "600–970" is L, the liquidity that other LPs hold in the bin. It is not our capital. The capital that the oracle twin puts into one first burst is the order size: median 66 USD (judge weeks) and 108 USD (rank weeks), capped at 1,000 USD (`2026-12-11-e40-report.md` §6.1). §9 asks for "at which capital".
- Effect. None on the verdict. The size statement of the "not reachable" outcome is wrong.

### F4. The claims "below 0 at every point at J + 1" have no data behind them. Severity: wrong number (unsupported claim).

- Rows:
  - §10: "F4 is below 0 at all 54 grid points, at J and at J + 1, in both periods."
  - §9, the line after the table: "the place rows of F4 are below 0 at every point, at J and at J + 1".
  - §5.3, second bullet (partly).
- Evidence. J + 1 rows exist only at the frozen point (K = 500, N = 1) and only on the judge weeks. In `e36/place/inputs.json` they are `items.2.daily_j1` and `t_prime_j1_usd_a_trigger`, −1.08 and −1.31. `e36/k8/judge-j3.json` and `rank-j3.json` hold `row: "J=3"` only and no J + 1 key. No rank-period J + 1 row exists, and no grid-wide J + 1 row exists.
- Effect. None on any verdict. No point is positive at J, so "delay-fragile" (§9) cannot apply. Change the text to "at J at all 54 points in both periods, and at J + 1 at the frozen point on the judge weeks".

### F5. K8 "small-N points" misstates which points keep K8 open. Severity: wrong number (cosmetic for the verdict).

- Rows:
  - §5.1, F4: "the upper bound is above 0 at some small-N points (N = 1, 3, 10 …, 6–8 of 14 days with a taken trigger at N = 1)".
  - §10: "The small-N points keep K8 open only because their bounds are wide."
- Evidence (files, upper bound above 0, counted by N):
  - `rank-first-read.json`: F4-a has N=100 at 4 points and N=all at 4. F4-b has N=100 at 5 and N=all at 5.
  - `judge-first-read.json`, F4-b: N=30, N=100 and N=all at 1 point each.
  - The source says so: state-engine item of 2026-12-11 01:05 UTC, point 4: "In the rank part N = 100 and all also stay above 0". The draft dropped this.
- Days with a taken trigger at N = 1 (every K): 6 in the judge part and 7 in the rank part. The "6–8" range is not in the data. The 8 is the count of no-trigger days in the judge part at K = 500, N = 1.
- Effect. None: K8 does not fire under either reading. But the "only because" in §10 is wrong. The large-N points in the rank part also keep K8 open (the two −96 % cycles in `Cj552…` widen those bounds).

### F6. The judge-week rows do not carry the label "trigger level fitted on overlapping data". Severity: missing label.

- Rows: the K6 judge cells, the K8 judge rows, the F4 place rows (§4) and the §5.1 outcomes of F3 and F4.
- Rule:
  - Program text, §3.1 table, line 314: "every judge-week row of a rule that uses the burst detector (F1, F3 and F4) carries the label 'trigger level fitted on overlapping data'".
  - Also `2026-12-06-e39-prereg.md` line 154 and E36 §6.4 item 3.
- Evidence. `grep -i overlapping` on the draft finds no match.

### F7. M_trials does not add the inherited trials. Severity: missing label.

- Row: §7 (M_trials 218).
- Rule. Program text §6.5, row "Inherited trials": "F1, F3 and F4: 117 each, from the burst level … The pool score: 270 (§4.3). The report adds them to the M_trials of each rule that uses them."
- Evidence. §7 prints 218 only, with no figure per rule. F4 uses both the burst level and the pool score. The registry count itself is right (F10).
- The same §6.5 table also says: "Reported rows … Each report prints the count of its reported cells and 5 % of it". The draft does not print it.

### F8. The frozen point carries the flag "dust", and the report does not show it. Severity: missing label.

- Row: §4, frozen point K = 500 USD, N = 1.
- Rule. E36 §4.1 item 5: "A point with a mean order below 100 USD gets the flag 'dust'".
- Evidence. In `e36/place/inputs.json` the facts of `F4-a` and `F4-b` at `K=500|N=1` are `mean_order_usd` 45.77 and `dust: true`. In `judge-first-read.json`, 23 of 54 points are dust.

### F9. The early-end verdict rests on note N9. §1 says that no later input can change it. Severity: missing label.

- Row: §1: "No later input can change it (main-thread answer of 19:32 UTC)".
- Evidence:
  - The answer of 19:32 UTC (`progress/rules.md` line 813 ff.) has no such sentence.
  - N9 (`2026-12-09-main-thread-notes.md`, 2026-12-10 09:46 UTC, 4 minutes after the E37 outcome) says that the other reading is possible: "F2 contenders of S3 and S4 scored by their own band and their E38 twin". It also says: "the owner can take the other reading."
  - Under that reading, the F2 place rows and the follow twin (place-rule item 7) never ran. So for F2 the gate result is "not computed", not "fails".
- The verdict follows under the adopted N9 reading. §1 must name that condition and remove the sentence "no later input can change it". F1 does not depend on its reading choice (see F2).

### F10. Look-ahead at the window edges: style labels use data after the ranking window. Severity: missing label (no effect on any verdict).

- Rows: the second period of K1, K2 and K5 (ranked on window E39, 2026-09-07 → 10-04, then judged on 10-05 → 11-01), and K4 origins B and C.
- Evidence:
  - `code/persistence/activity.py` line 298 sets `--period-end` default 1,793,577,599 (2026-11-01 23:59:59). Line 355 runs the life of an open position to that end. Width is max(hi) − min(lo) over all events (Push 1 inputs §1).
  - `keys.py` reads one style per position from `valued_<venue>.parquet` for every window in `WINDOWS = {A, B, C, E39}` (lines 96–97 and the SQL near line 186).
  - So a position that is open at the end of window E39, B or C gets its style (S1–S4) and its report-row exclusions (`le2slots` and the others) from events after that end. Those events can fall in the period that the window then judges.
  - The E37 null report discloses this for B and C only (reading 6). It is not disclosed for window E39, and the final report does not mention it.
- Effect. None:
  - K1, K2 and K5 fail on counts. The S1 top decile is 2 operators a window, against a minimum of 30 operators or 8,000 cycles.
  - K4 needs origin A, and its bound there is far above 0.
  - The reported S6 origin-C row (lower bounds 43.2 and 55.0), which §5.1 cites, is the most affected row.

### F11. Cosmetic: hours, times and a credit gap

- §2 hours table:
  - The row "K8, row 'first read'" gives +72 h in the column "Hour after D129". The main-thread answer of 2026-12-10 00:05 UTC, item 4 (`progress/state-engine.md` line 849), moved "the gates of +72 h" to +96 h. That covers K3, K5, K7, K8, K9 and J, so the value is +96 h.
  - K6 shows "—". But the E40 dated note of 2026-12-11 01:23 UTC, item 1, set K6, K7 and K9 "by +96 h" with D129 as its source. That note came after the hour of +48 h had passed. The E40 report §9 item 1 says that the amendment "moved every E40 hour to +96 h". The amendment did not touch the gates of +48 h. Deviation 6 is the right treatment, and it can name this note.
- Rounding of the hours (file times; T0 is epoch 1,796,746,508):

  | Kill | Draft | File time | File hour |
  |---|---|---|---|
  | K1 | +48.16 h | 16:25:04 | +48.17 h |
  | K4 | +41.45 h | 09:42:45 | +41.46 h |
  | K5 | +96.11 h | `t` 16:22:28 | +96.12 h |
  | J | +93.31 h | 13:34:14 | +93.32 h |

  K2: the draft gives 22:15:21 UTC. `e38/k2.json` `t` = 1797027323.0 and its mtime are 22:15:23.
- §8.1: the gap between the meter and the broker is 59,272,090 − 59,203,298 = **68,792**, not 69,186. The 69,186 appears to use a broker figure at the time of the meter read (19:24 UTC). That figure is not in the table.
- §3 note 1:
  - It lists origins A/B/C (20/16/14 qualified) as "each rank window". K1, K2 and K5 use windows A and E39. E39 has 14 qualified operators (K1 report §3).
  - The K8 row at J is "reported" here. E36 §6.1 item 8 makes it the row that confirms K8. It is moot, because the row "first read" did not fire.
- §3 note 5: "The K8 row at J first stopped at the 2 % fault line". It was the F4 place rows that stopped: 3.77 % and 2.05 %. The rank part of the K8 row at J had 2.5 %. The judge run stopped because every judge day held a fault (state-engine 16:26 UTC, points 2 and 4).

---

## Rows checked and found right

### Kill table (§3), 10 rows

- **K1.** Matches the source and `e35/k1/k1-binding.json`:
  - Top-decile S1 operators with an S1 cycle: second period 1 of 2, judge weeks 0 of 2. Minimum 30.
  - Level 0.967. Resamples 99,999.
  - Windows: second period 1791158400–1793577599, judge weeks 1793577600–1795391999.
  - Ranking: window E39 for the second period, window A for the judge weeks. This is right by program text §3.2 item 4.
  - Result "not shown" is right: the counts are under the minimum.
- **K2.** `e38/k2.json`:
  - Judge weeks 0 cycles against 20,000. Second period 196 against 8,000.
  - Minimum counts per the E38 prereg §8 and the note of 2026-12-08 17:00 UTC.
  - Read at +78.00 h, which is the hour that D129 set.
  - Meta file `fetch-order-hold80000-meta.json`: `k2_cycles` {judge 0, second 196}. Window files hold 25,756 cycles (days 11-02 → 11-22) and 21,499 cycles (10-05 → 11-01).
- **K3.** `e39/search.json`: `run: false`, coverage 0.96133 against 0.98, 0 contenders, `t_utc` 16:15:18Z. Level: 0.10, simultaneous (E39 §21 item 1). "Not run: no object" is right.
- **K4.** `e37-null.json`:
  - Top decile in origin A: S1 2, S2 19, S3 45, S4 1,256.
  - `upper_kill`: S3 289.518 (A), 1,731.465 (B). S4 794.600 (A), 1,138.018 (B), 2,402.216 (C).
  - S = 4, level 0.975, upper side.
  - "Not shown" is right under §9: the bounds are above 0. See F1 and F10.
- **K5.** `e38/k5.json`: the counts are those of K2. Written 16:22 UTC, after the hour of +96 h.
- **K6.** `e40/k6.json`:
  - Token-days 701 (judge weeks) and 605 (rank weeks), against a minimum of 335.
  - Upper bounds: judge −0.845 (X1) and −0.706 (X2), rank −1.293 and −0.922. Each is the widest of three, at level 0.95, with 99,999 resamples.
  - Faults 6. Fires.
  - Sensitivity file: rank −1.166 and −0.845. The draft's −1.17 and −0.84 are right.
- **K7 and K9.** "Not run: G1 closed F3 first" is right. The levels 90 % and 95 % match the E40 prereg §9.
- **K8, row "first read"** (`judge-first-read.json`, `rank-first-read.json`):
  - 14 days per period, including 11-22, the thin day that the main thread allowed at 2026-12-10 18:35 UTC.
  - Day 11-16 replaces day 11-08 (rule of the E36 note of 18:10, item 3).
  - Entered windows: 1,399 (judge) and 1,574 (rank). Faults 7 and 8. V = 54. Level 1 − 0.10/54.
  - θ below 0 at all 54 points in both periods. Judge −77.7 to −5,009.4, rank −59.3 to −14,487.7 USD a month.
  - Upper bound above 0 at 17 and 22 points (judge), 34 and 35 points (rank). Does not fire.
- **K8 at J = 3** (`judge-j3.json`, `rank-j3.json`):
  - The same 14 days and windows. 0 faults.
  - Points with the upper bound at or below 0: 36 and 26 (judge), 20 and 22 (rank).
  - θ ranges match the state-engine item of 16:37 UTC.
- **Look-ahead, apart from F10:**
  - No kill or place row reads data after 2026-11-22. The last F4 window on 11-22 is at 23:00, and its span is about 20 minutes.
  - The F4 gate cut (24.8525) is from `search-reported-bracket.json`. The cut was fixed before any F4 output (`2026-12-10-f4-spans.md` §4).
  - The K8 rank lists use window rows up to the day before each Monday.

### Place rows (§4), 12 rows × 2 contenders

All match `e36/place/inputs.json` (`2047f143…`). `inputs.first.json` differs only by the daily-net keys (checked field by field).

| Row | F4-a | F4-b |
|---|---|---|
| ρ̄ | 0.37979 | 0.52130 |
| G_eff | 33.871 | 26.371 |
| Level α | 0.0029524 | 0.0037920 |
| Frozen point = D107 point | K 500, N 1 | K 500, N 1 |
| Taken triggers | 26 | 26 |
| Median share | 0.0999999999, so L × 2 does not bind | the same |
| Mean, USD a month | −94.621 | −115.176 |
| Item 1, lower band | −178.014 | −215.116 |
| Item 2, L × 1.25 | −97.985 | −118.643 |
| Item 2, without the best token-day | −93.360 | −113.910 |
| Item 2, T′ at J + 1 | −1.0787 | −1.3115 |
| Item 2, L × 2 | −103.276 | −124.097 |
| Item 3, net against p95 (the 190th of 200 lists) | −94.62 against −69.977 | −115.18 against −70.489 |
| Points with a mean above 0 | 0 of 54 | 0 of 54 |
| Valid points | 54 | 54 |

- Correlation of the two frozen points: 0.5827.
- Faults: 4 `no_hold_path` of 2,147 windows (0.186 %), the same at J + 1.
- Registry seq 219–334: all 116 return series equal the daily nets in `inputs.json` (grid, J + 1, L × 1.25, L × 2, judge look). Each replaces seq 100–215. Those rows were added at 2026-12-11 01:41 UTC, before any output.

### Outcomes (§1, §5.1), 7 rows

- F3 is "not reachable" (K6 fires in both periods). The sizes are right, except the "capital" in F3 of this file.
- F4: K8 does not fire, so "not shown". The place rows fail items 1 to 3. See F4, F5 and F8 of this file.
- F1: no contender. The verdict holds under either reading of E39-N26.
- F2: no contender under N9 (see F9). The E37 figures are right: S3 key 1 124.5 / −7.0 / p 0.0095, key 2 73.4 / −91.5. S4 key 2 −621.1. The estimate of about 230 operators (key 2 of S3) is right.
- S1: "not shown". The S2–S7 row (S6 origin C 43.2 / 55.0, p 0.020; origin B p 0.4175) is right.
- The third-outcome checks hold. The E38 delay curve has no point above 0 (state-engine 17:46 UTC, seq 35).
- **Verdict.** No family holds a rule place, so the early-end rule applies. This follows from the rows under N9 (F9).

### M_trials (§7)

- `python3 code/persistence/registry.py verify` gives `ok rows 335 head ca8b17777f1a…4983b`.
- `count`: M_trials 218. By kind: grid 162, variant 27, delay 11, feature 7, origin 4, judge look 4, split 3, pool-score 0, class B 1. All match.
- By track, from the id prefix: E36 116, ledger twin 64, E37 13, E39 13, E40 6, E38 2, second and third looks 3, E34 1. The sum is 218, and all match.
- The file SHA-256 is `63d331a9…2eff`. Its last change is `b9cb22c`.

### Hashes (§12): 18 of 18 match `sha256sum` on the server

`e35/k1/k1-binding.json`, `e38/k2.json`, `e38/k5.json`, `e38/ledger/fetch-order-hold80000-meta.json`, `census/null/e37-null.json`, `e39/search.json`, `e40/k6.json`, `e40/oracle.jsonl`, `e40/k6-sensitivity-unsold.json`, `e36/k8/judge-first-read.json`, `e36/k8/rank-first-read.json`, `e36/k8/judge-j3.json`, `e36/k8/rank-j3.json`, `e36/place/inputs.json`, `e36/place/inputs.first.json`, `e43-j.json`, `e34/passlist.json`, `final/credits-by-job.json`.

### J (§6) and credits (§8)

- `e43-j.json` matches the draft: p90 (f + c) 403.03 ms, n 4,589, hop 3.3045 ms (4,258), landing 191, total 597.334 ms, 2.778 slots, J = 3. The cut of +92.7 h also gives J = 3 (594.48 ms).
- `final/credits-by-job.json`: `total_ledger` 18,577,937, `n8_rows` 4,046,623, `total_real` 59,044,167. `by_track` matches §8.2 to the credit.
- 18,577,937 + 40,466,230 + 159,131 = 59,203,298. The track sums and shares are right.
- Not checked: the broker total and the stream units. They need `/v1/status`, which is out of scope.
