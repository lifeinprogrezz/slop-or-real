# PRO-7: the S6 gate of the June split, fixed before its data

> Public edition of an internal file, written on 2026-12-12, before the second test. Names, server names and internal links are removed. The rules and the numbers are not changed. File paths are changed, and some files that the text names are not public. The commits that prove the dates are in the private repo. "Dato" means measured or read. "Estimación" means a model or a judgement. Codes such as D131 or F10 point to the internal decision log.

Status: fixed on 2026-12-12 21:31 UTC (+101.27 h), before any June-split data is fetched or read. Decision D131 (the owner). Owner of the text: Claude (main thread).

## Why

The E37 null (2026-12-10-e37-null.md) has one reported row with both lower bounds above 0: S6 in origin C (judged 2026-09-28 → 10-18), key 1 lower bound 43.2 and key 2 lower bound 55.0, p 0.020, 89 top-decile operators (dato). The same style fails in origin B (judged 10-12 → 11-01, p 0.42), and origin A has no CLMM census of the judge weeks. S6 is the narrow CLMM style held 24 h or more (Whirlpool and Raydium CLMM, 25 tick spacings or less), so a copy delay of about 0.6 s matters little to it (estimación). This is one reported row among many, so it is a lead, not a claim.

## The gate

The June split (program text §12, decision D130 point 4) runs the E37 null on rank 2026-06-01 → 07-26 and judge 07-27 → 09-06, with the code of the E37 null as it is at the split run (`code/persistence/null.py`, with the fix of C66).

1. **S6 holds** if, in the June split: key 1 and key 2 of S6 both have a one-sided 95 % lower bound above 0 (the same bounds as the E37 null table), and the S6 top decile has 30 operators or more.
2. **Else S6 is closed as a lead**: a lower bound at or below 0, or under 30 top-decile operators ("not shown"), or a missing S6 row.
3. If the route gate of §12 fails, the S6 row carries the flag "route not checked", and S6 cannot hold.
4. Only S6 is gated. The other styles are printed as §12 says. A June result of another style opens nothing.

## What follows

- **S6 holds:** Claude drafts a pre-registration of an S6 study for the owner: operators ranked on data before 2026-11-23, judged on 2026-11-23 → the last whole day before the run, the absolute net after all costs in EUR, our copy delay, the size as an output (D106, D107). Reading data of 2026-11-23 or later for it needs the owner's yes in a new decision.
- **S6 closed:** no S6 study. The end steps of program text §7.3 follow.
- The June split counts in M_trials (§12). This gate adds no trial: it reads one row that §12 already prints.

## Amendment 2026-12-12 21:51 UTC (+101.61 h), before any June key or style is computed

A separate review agent (R2–R5, read-only) found gaps. This amendment closes them. No June event has been read by the main thread.

1. **Look-ahead (red team F10).** In the E37 null, a position open at a window end got its style and its report-row exclusions from events up to 2026-11-01 (`activity.py` `--period-end` default). S6 is defined by life (24 h or more), so the origin-C lead is the row most affected (red team F10). The lead may be partly an artefact. In the June split:
   - Style labels and report-row exclusions use only events at or before the rank-window end, 2026-07-26 23:59:59 UTC. An open position's life runs to that end.
   - Judge keys use only events at or before the judge-window end, 2026-09-06 23:59:59 UTC.
   - No event after 2026-09-06 enters any June number.
   This makes the June gate stricter than origin C. The report states it next to the S6 row.
2. **Route gate bar.** The route gate is the truth check of the E37 pre-registration §9, with its bar: median error at most 5 bps, and Σ census ÷ Σ chain inside 0.97–1.03 for deposit and withdrawal, per venue. Its positions come from the E37 rank weeks (past state exists from 2026-09-07 only), and it checks the same decoder that reads June. For S6, the Whirlpool and the Raydium CLMM venues must both pass. A failed or missing venue means S6 cannot hold.
3. **Gate item 4, new wording.** A June result of another style opens no study. The reading table of program text §12 and its question to the owner stay as written.
4. **Pins.** Before the June null runs, census writes a dated note with the SHA-256 of `null.py`, `keys.py`, `judge_keys.py`, `activity.py` and `operators.py`, and the June parameters: the windows, the two period ends of item 1, the whole-supply threshold window and the life-class end. The main thread reads the note and answers before the null runs.

## Amendment 2, 2026-12-12 22:32 UTC (+102.29 h), D133, before the June null

The truth check (census item 19, dato) passes Whirlpool and fails Raydium CLMM on withdrawals (median 7.89 bps against 5 bps). The cause is the stated bias of program text §12: the census keeps Raydium fees inside withdrawals. No June S6 number had been read. The owner chose option (b) (D133).

1. **S6 is judged on Whirlpool positions only.** The style S6, the rank score, the top decile, the matched random set, key 1 and key 2 use only Whirlpool positions of the S6 definition. This replaces amendment item 2's rule that both CLMM venues must pass. Whirlpool must pass, and it did.
2. **The bars do not change:** key 1 and key 2 both with a one-sided 95 % lower bound above 0, and 30 or more top-decile operators. Else S6 is closed as a lead.
3. **The all-venue S6 row is printed** with the flag "Raydium CLMM route failed". It decides nothing.
4. **One registry row** for the Whirlpool-only configuration, before the null runs.

## Amendment 3, 2026-12-12 22:35 UTC (+102.34 h), D134, before the June null

1. Census may fix the Raydium CLMM decoder (liquidity and fees apart in a `decrease_liquidity`) and run the same truth check again: the same 3,000 positions, the same chain reads, the same bar.
2. If Raydium CLMM passes before the June null runs, S6 is judged on Whirlpool and Raydium CLMM positions, as in amendment 1. Else on Whirlpool only (amendment 2).
3. The null waits for the fix until 2026-12-13 08:00 UTC at the latest.
4. The June Raydium events use the fixed decoder in every case, and the report says so.
