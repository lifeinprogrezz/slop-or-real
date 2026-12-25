# Talked out of it

I gave a team of AI agents one month and €786 to find me an edge in DeFi. They checked 13.4 million liquidity positions on Solana. The best thing they did was talk me out of it.

This repo is the case study: what the agents did, the rules they had to pass, what failed, the aggregate data and the code of the tests.

![13.4 million positions, 32 days, 786 euros, 146 decisions, 0 strategies funded](docs/img/1-count.png)

## The short version

1. **No strategy got real money.** 32 days, 146 logged decisions, 66 logged corrections, 0 funded. These are the counts at the close. Correction 67 came after it: the first draft of this page told the DOGE-SOL result wrong.
2. **69% of positions did not lose to holding. Half of the wallets did.** 30.9% of closed positions ended below holding the tokens. By wallet, with open positions included, it is 51.6%. The median position beat holding by 0.011%, before network fees, and two of three positions lasted under one hour. 91% of the positions are on Meteora. If each position paid 10 cents to the network, 59.6% would end below holding. Weighted by deposit, 41.1% ended below holding. [The data](data/lp-vs-hold/README.md)
3. **The best lead was false.** It had p = 0.02 and two data faults. An agent with one job, to attack the work, showed why the first one mattered. With both fixed and on data no agent had seen, the edge did not hold. [The story](docs/false-lead.md)
4. **The last idea shrank each time we made it more real.** $159 in 48 hours on a $2,000 deposit in the first paper test. $6 in two days on $10,000 with the stock and cash that it needs in place. [The story](docs/last-idea.md)
5. **Two other paper lines passed their bar and got no money.** A hedged range on DOGE-SOL passed 4 of 4 live weeks, but only 2 of 6 weeks in a replay of the past. A stablecoin pool passed at $50,000 and failed at $10,000. [The full results](docs/everything-we-tried.md#the-two-lines-that-passed)

## Give it to your agent

**Connect it.** The page is [slop-or-real.vercel.app](https://slop-or-real.vercel.app). Paste this to your agent:

```
Connect yourself to this MCP server: https://slop-or-real.vercel.app/mcp (HTTP, no login). The steps are in https://slop-or-real.vercel.app/llms.txt
```

**Check a post.** Paste a post that says "50 agents made me money while I slept". Your agent checks the sums, the luck and what is missing, and writes a short reply. In our test an agent alone already found the bad posts. With the checker it also saw which posts hold: 29 of 32 right, against 20. Two of the 32 posts were faulty, and part of the gain is wording. [The test and its limits](docs/claim-exam.md)

**Check your own idea.** An agent can use this repo to check a liquidity or arbitrage idea before you trust it. It applies the gaps that we measured between a test and the chain, and searches 45 earlier attempts.

Open this repo as the folder of your agent and point it to [`skill/SKILL.md`](skill/SKILL.md). In our test on 20 new plans with a hidden error, an agent with the skill caught 18. With a local [MCP server](mcp/README.md) it also caught 18, and with nothing 16. That difference can be luck. [The test and its limits](docs/agent-exam.md)

## What I would copy for any agent project

- **Write the pass rule before you see the data.** Commit it, so that the time is on record. Our commits are in the private repo, so here you must take the dates on trust. Two examples: [the persistence gate](docs/rules/persistence-gate.md) and [the stock-gap curve](docs/rules/stock-gap-curve.md).
- **The author must not be the only checker.** One agent builds, another attacks. [What the red team found](docs/rules/red-team-findings.md)
- **Ask several models the same question, blind.** Three models gave 0.15, 0.35 and 0.50 for the number that moved the last idea most. A fourth compared it with market data and got 0.65 to 0.69. With one model you never see that gap.
- **Log each wrong number.** A correction is a file entry, not a quiet edit.
- **Cap the spend and watch the agents.** The agents stopped one night for almost 24 hours. After that a watchdog sent me an email when no agent was at work.
- **Do not fund what fails the rule.** The last idea made money on paper, failed its rule and got no money.

![Me, builders, red team and blind models](docs/img/2-team.png)

## What is here

| Path | What it is |
|---|---|
| [`docs/`](docs/) | The stories and the list of everything we tried |
| [`docs/rules/`](docs/rules/) | Public editions of two pre-registrations and one red-team report |
| [`skill/`](skill/) and [`mcp/`](mcp/) | The toolkit for agents: a skill, a command line and a local MCP server. Read only, no key, no wallet |
| [`data/lp-vs-hold/`](data/lp-vs-hold/) | Aggregate tables of 13.4 million LP positions. No wallet address |
| [`data/persistence/`](data/persistence/) | Output of the two "do winners keep winning" tests |
| [`data/stock-gap/`](data/stock-gap/) | The final two-day result of the last idea |
| [`web/`](web/) | The landing page and the MCP server over HTTP |
| [`data/agent-exam/`](data/agent-exam/) | The two sets of 25 plans that tested the toolkit |
| [`data/claim-exam/`](data/claim-exam/) | The 62 invented posts that tested the claim checker |
| [`code/persistence/`](code/persistence/) | The persistence test: matched sets, permutation test, bootstrap |
| [`code/stock_gap/`](code/stock_gap/) | The paper recorder and the simulator of the last idea. It sends no order. The test fixtures are synthetic |

What is not here: the private working repo, the raw chain data (many GB), the wallet-level tables, the pipeline that read the chain, and the recorded stock quotes. The terms of the quote API do not let us share the quotes. So you can check the code of the tests, but you cannot rebuild the 13.4 million rows or the stock-gap results from this repo alone.

## Run the tests

Python 3.10 or later. Only the persistence test needs a package (`pip install numpy`).

```
cd code/persistence && python3 test_null.py
cd ../stock_gap && python3 test_gap_live.py && python3 test_seat1_curve.py && python3 test_seat1_forward.py
```

## Read this before you quote it

- €786 is what I paid for data, servers and about €58 of SOL for a network test. About €85 of it is unused server credit. It leaves out my AI subscriptions. The euro figures are estimates, because some bills were in dollars.
- Paper results come from quotes, not from real fills.
- "Below holding" compares a position with the same tokens kept in a wallet. It is not profit in dollars.
- This is a record of one project. It is not financial advice.

## Who did what

I set the goal, chose what to follow and made the final calls. Claude agents did most of the research, code and writing, this README included. Grok, Gemini and Composer did blind designs, builds and checks in the last phase. The red team was a separate Claude agent, so it was not fully independent.

[@lifeinprogrezz](https://x.com/lifeinprogrezz)
