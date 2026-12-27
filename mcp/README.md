# Agent toolkit

A read-only toolkit for an AI agent. It answers one question first: **what happened when somebody tested an idea like this one?** For liquidity on Solana it also says if a backtest survives the gaps that we measured between a model and the chain.

It uses no key, no wallet and no network. It reads the JSON files of this repo. It gives no financial advice.

Graders prefer its answers to questions about an idea, and it failed our own rule on false statements. [The tests on real questions](../docs/idea-exam.md). There is also a [skill](../skill/SKILL.md) for an agent without MCP.

The same server over HTTP is in [`web/`](../web/README.md).

## Install

You need Node 22.18 or later. Run the command from the root of this repo.

**Claude Code:**

```sh
npm ci --prefix mcp && claude mcp add --scope user slop-or-real -- node "$PWD/mcp/src/server.ts"
```

**Any other MCP client:** run `npm ci --prefix mcp`, then add this to the configuration of the client. Use the full path of your copy.

```json
{
  "mcpServers": {
    "slop-or-real": { "command": "node", "args": ["<full path of this repo>/mcp/src/server.ts"] }
  }
}
```

**No MCP:** use the same core from a shell. See [`skill/SKILL.md`](../skill/SKILL.md).

```sh
node mcp/src/cli.ts prior_attempts '{"idea": "copy winning LP wallets"}' --text
```

## Tools

| Tool | Question |
|---|---|
| `prior_attempts` | What happened when somebody tested an idea like this? 45 attempts of ours and 79 results with a source |
| `stress_test` | Which measured gaps apply to this result, and can they change its sign? |
| `lp_base_rates` | What did real closed positions of this kind make against holding? |
| `capital_check` | Is there a size that pays the fixed cost and does not dilute the pool? |
| `audit_test` | Can this test result be luck, and what must the next test fix first? |
| `check_claim` | Does a post about bots that make money hold on its own numbers, and what does it leave out? [Its test](../docs/idea-exam.md#posts-three-versions-no-gain) |

## Example

A test on Orca shows +130 USD in a week on 4,000 USD. It reads the liquidity once an hour and holds each range for 30 minutes.

```sh
node mcp/src/cli.ts stress_test '{"venue": "orca", "style": "recentering", "capital_usd": 4000, "period_days": 7, "gross_fees_usd": 300, "price_and_range_pnl_usd": -150, "costs_usd": 20, "liquidity_source": "hourly_snapshot", "median_hold_minutes": 30, "counts_swap_cost": true}' --text
```

The answer is -39.20 to +123.40 USD. In three pools with bursts real fees were 0.44 to 0.51 times such a model. In a steady pool they were 0.98 times.

## How to read an answer

- `measured`: read from the chain, from an API or from a quote.
- `estimate`: a simulation on real data, or arithmetic.
- `scenario`: a what-if value that nobody measured. It is never in the net.
- `no_evidence`: nothing that we measured applies. This does not confirm the result.
- `source` points to a paragraph of [`EVIDENCE.md`](EVIDENCE.md) with the sample, the dates and the limits.

## Limits

- Our own evidence is from November and December 2026, mostly from Solana. It gets old. Fees and rates change.
- We have nothing measured on many subjects, for example forex, courses and signal groups. The answer then says so.
- Some rows rest on one pool or four pools. Read the scope.
- The full reports are private, because they hold wallet addresses. You can check the public data files, not each report.
- The project is closed. Nobody updates the numbers.

## Test

```sh
cd mcp && npm test && npm run typecheck
```

[`SPEC.md`](SPEC.md) is the contract. A test looks for addresses, IPs, e-mails and home paths in `mcp/` and `skill/`.
