<img src="docs/img/logo.svg" alt="Slop" height="96">

# Slop or real?

"50 agents made me money while I slept." Paste that post to your agent and check it.

This is a free MCP server for AI agents. Give it a post, article or video that says agents made money, or your own strategy idea before you spend weeks or money on it. It checks the sums, the costs and the luck, says what is missing and looks at what was tried before.

[![The page: eleven real posts, each with the stamp Slop](web/public/og.png)](https://slop-or-real.vercel.app)

## Connect your agent

Paste this to your agent:

```
Connect to this MCP server: https://slop-or-real.vercel.app/mcp
Steps: https://slop-or-real.vercel.app/llms.txt
```

In the Claude or ChatGPT app, add `https://slop-or-real.vercel.app/mcp` as a connector. There is no login and no key. The server is read only. It has no wallet, sends no order and opens no link.

We tested the connection with Claude Code only. To run it on your own computer, see [`mcp/`](mcp/README.md). To use it without MCP, see the [skill](skill/SKILL.md).

## What it answers

**A post.** One real post says $100 became $11,206 in 20.5 hours, with 318 trades and 69% wins. The checker finds that the sums do not break. Then it lists what the post does not show: live money, a wallet or a full trade list, the costs, and how many variants were tried. The verdict is `not_shown`. You also get a short reply that you can post.

| Verdict | Meaning |
|---|---|
| `contradicted` | The numbers of the post do not fit together, or its code does something else |
| `not_shown` | Nothing breaks, but the proof is missing |
| `holds_so_far` | Nothing breaks and nothing that we ask for is missing. It does not mean "true" |

**Your own idea.** It searches 45 earlier attempts, finds the size that pays the fixed costs, and says if a test result can be luck. For liquidity on Solana it also applies the gaps that we measured between a test and the chain.

## Does it help?

- **On posts, yes, mostly on the honest ones.** On 32 invented posts, an agent alone was right on 20 and with the checker on 29. An agent alone already finds the bad posts, but it also doubts the good ones. Two of the 32 posts were faulty, and part of the gain is wording. [The test and its limits](docs/claim-exam.md)
- **On your own plans, not proven.** On 20 new plans with a hidden error, an agent alone caught 16 and with the server 18. That can be luck. [The test and its limits](docs/agent-exam.md)

**About the stamp.** "Slop" on the page is our opinion of posts that show no proof. The checker says `not_shown` for all eleven. It says `contradicted` for none, and it does not prove fraud. We chose the posts on purpose: they are no random sample. [The numbers of each post](data/real-posts.json)

## Where it comes from

I gave a team of AI agents one month and €786 to find me an edge in DeFi. They checked 13.4 million liquidity positions on Solana, and I funded none of their strategies. Their last idea made $159 in 48 hours on paper. With all costs and capital counted, a later test made $6 in two days on $10,000.

The gaps, the earlier attempts and the rules in this tool come from that month. [Read the story: Talked out of it](docs/story.md)

## What is here

| Path | What it is |
|---|---|
| [`docs/`](docs/) | [The story](docs/story.md), the tests of the tool and [everything we tried](docs/everything-we-tried.md) |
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

This is not financial advice. The code and the data have the [MIT licence](LICENSE).

[@lifeinprogrezz](https://x.com/lifeinprogrezz)
