# Agent toolkit: contract

One pure core (`mcp/src/core/`, TypeScript, no I/O except reading `mcp/data/*.json`), three doors: this repo, a skill file (`skill/SKILL.md`), and a local stdio MCP server (`mcp/src/server.ts`). Node 22.18 or later. Only runtime dependencies: `@modelcontextprotocol/sdk` and `zod`. Tests with `node --test`.

## Rules for every answer

- Read only. No key, no wallet, no order, no network call in version 1.
- It never says "buy", "deposit" or "safe". It says what was measured, on what, and what is still unchecked.
- Every number carries `kind` (`measured`, `estimate`, `scenario`), `source` (a file of this repo), `as_of` (date) and `scope` (venue, pools, sample size).
- `scenario` is a what-if value that nobody measured, or a measured gap whose condition the caller did not confirm. It is never mixed with a measured haircut in one headline number.
- Out of scope means the answer `no_evidence`, never a guess. An EVM pool gets no Solana haircut as if it were measured.
- Each `source` is a paragraph of `mcp/EVIDENCE.md`, which says how, on what and when it was measured.
- Output: short JSON in `structuredContent`, plus a text form under 350 words (600 for `prior_attempts` and `check_claim`).

## Tools

1. `stress_test`. In: `venue`, `style` (`static_range` | `recentering` | `perp_hedged` | `cross_venue_arb`), `capital_usd`, `period_days`, `gross_fees_usd`, `price_and_range_pnl_usd`, `costs_usd`, optional `liquidity_source` (`every_swap` | `hourly_snapshot` | `daily_or_tvl`), `hedge_mark` (`perp` | `pool`), `token_transfer_fee_bps`, `recentres`, `swap_cost_bps`, `counts_swap_cost`, `fill_fraction`, `fixed_monthly_usd`, `median_hold_minutes`, `asset_class` (`tokenized_stock` | `crypto` | `stable`: the hedge gap was measured on tokenized stocks only). Out: `status` (`measured` | `estimated` | `arithmetic_only` | `no_evidence`), `venue_family`, `summary`, `claimed_net_usd`, `lines[]` (each haircut, its size, kind, source), `net_after_lines_usd` as a range, `sign_flips[]`, `scenarios[]`, `unchecked[]`, `next_checks[]`. Lines add, they never multiply. The net holds `measured` and `estimate` lines and is `null` without a line. Unknown input fields are refused.
2. `lp_base_rates`. In: `venue`, optional `month`, `life`, `deposit_bucket`. Out: the published cell with `status: found`. For a cell that is not published: `status: no_evidence`, `cell: null`, and the nearest published parent apart, in `nearest_parent`, with `fallback: true` and the `dropped` dimensions. A venue out of the census gets no parent.
3. `prior_attempts`. In: `idea` (text), `platform` (11 values) and `action` (21 values), optional `venue`, `style`. Out: up to 3 attempts of the same market and kind of trade, with rule date, verdict, what killed it, trial count and source. `what_happened`: up to 3 results from `facts.json` whose `scope` holds the market and the kind of trade. `for_the_agent`: how to answer. With nothing near: `status: no_evidence`, and the agent is told not to mention tests of other markets.
4. `capital_check`. In: `fixed_monthly_usd`, `fee_rate_month_pct` (dilutes with size), `other_rate_month_pct` (does not dilute: price and range loss, swaps, hedge), `pool_active_liquidity_usd`, `capital_usd`, `max_fixed_cost_share`, `max_own_share`, `risk_cap_usd`, `inventory_usd` (money that sits idle beside the position). Out: `corridor` or `null`, `reason`, `binding_limit`, break-even sizes, best size, `your_size`, `sizes[]`, `assumptions[]`.
5. `audit_test`. In: `returns`, or `mean` with `sd` and `n_periods`; `trials_direct`, `trials_inherited`, `best_item_profit_share`, `n_trades`, `rule_fixed_before_data`, `data_seen_before`. Out: `verdict` (`below_hurdle` | `likely_luck` | `cannot_tell` | `survives_these_checks`), chance that a zero-edge rule passes, DSR, minimum track record, `defects[]`, a frozen rule template. It gives an error without returns or statistics.
6. `check_claim`. A post about bots that make money goes in as facts. A verdict, the arithmetic, the luck, the questions and a short reply come out. Contract: [`SPEC-claims.md`](SPEC-claims.md).

## Data files

- `data/gaps.json`: one row per measured gap: `id`, `applies_to`, `effect` (`multiplier`, `capital_share`, `usd_example` or `flag`), `unit` (what the value counts), `value`, `range`, `kind`, `n`, `scope`, `as_of`, `source`, `finding` (text for the answer), `check`, `caveat`. Only `multiplier` and `capital_share` rows enter a calculation.
- `data/attempts.json`: `id`, `idea`, `keywords`, `venue`, `style`, `rule_date`, `verdict`, `killed_by`, `trials` (`null` when not known), `numbers[]`, `source`, `caveat`.
- `data/facts.json`: one checked result for each row: `id`, `fact`, `means`, `n`, `kind` (`measured`, `sourced`, `model`), `caveat`, `source`, `pairs` (the market and trade for which `check_claim` gives it, one result for each pair), `scope` (the markets and trades for which `prior_attempts` can give it). `tools/build_facts.py` builds it and stops at a result that nobody checked.
- `data/base-rates.json`: six tables (`all`, `venue`, `venue_month`, `venue_life`, `venue_deposit`, `venue_life_deposit`) of cells with `n_positions`, `n_wallets`, share below holding, quartiles, fees over loss. Floor: 1,000 positions, 100 wallets, and no wallet above 25 % of the cell. No crossed cell that can be subtracted down to a smaller group.

## Never in this repo

Wallet addresses, real names, server addresses, account or card facts, tax facts of a person, quotes from Jupiter or Backpack, copied third-party documents, links to private sessions.
