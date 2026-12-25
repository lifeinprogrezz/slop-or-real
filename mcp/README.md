# Agent toolkit

A read-only toolkit for an AI agent that works on DeFi liquidity ideas. It answers one question first: **does this backtest result survive the gaps that we measured between a model and the chain?**

It uses no key, no wallet and no network. It reads the JSON files of this repo. It gives no financial advice.

**Use the skill first.** It needs no install, and its agent can also search the evidence file. In our test on 20 new errors [the skill](../skill/SKILL.md) and this server both caught 18, and an agent with nothing caught 16. [The test](../docs/agent-exam.md)

The same server over HTTP is in [`web/`](../web/README.md).

## Install

You need Node 22.18 or later. Run the command from the root of this repo.

**Claude Code:**

```sh
npm ci --prefix mcp && claude mcp add --scope user talked-out-of-it -- node "$PWD/mcp/src/server.ts"
```

**Any other MCP client:** run `npm ci --prefix mcp`, then add this to the configuration of the client. Use the full path of your copy.

```json
{
  "mcpServers": {
    "talked-out-of-it": { "command": "node", "args": ["<full path of this repo>/mcp/src/server.ts"] }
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
| `stress_test` | Which measured gaps apply to this result, and can they change its sign? |
| `lp_base_rates` | What did real closed positions of this kind make against holding? |
| `prior_attempts` | Did we test this idea, and what stopped it? |
| `capital_check` | Is there a size that pays the fixed cost and does not dilute the pool? |
| `audit_test` | Can this test result be luck, and what must the next test fix first? |
| `check_claim` | Does a post about bots that make money hold on its own numbers, and what does it leave out? [Its test](../docs/claim-exam.md) |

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

- The evidence is from Solana, mostly from November and December 2026. It gets old.
- Some rows rest on one pool or four pools. Read the scope.
- The full reports are private, because they hold wallet addresses. You can check the public data files, not each report.
- The project is closed. Nobody updates the numbers.

## Test

```sh
cd mcp && npm test && npm run typecheck
```

[`SPEC.md`](SPEC.md) is the contract. A test looks for addresses, IPs, e-mails and home paths in `mcp/` and `skill/`.
