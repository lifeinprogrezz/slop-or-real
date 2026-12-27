<img src="docs/img/logo.png" alt="Slop" height="110">

# Slop or real?

**You have an idea to make money with a bot, an AI agent or crypto. See what happened when something like it was tested, before you put money in.**

This is a free MCP server for AI agents. Tell your agent the idea, or paste the post that sold you one. It answers with results of our tests and of studies, then checks the costs and the luck.

[![The page: a card that says 112 times the money, stamped Slop, beside the question Slop or real? Ask your agent.](web/public/og.png)](https://slop-or-real.vercel.app)

## Connect your agent

Paste this to your agent:

```
Connect to this MCP server: https://slop-or-real.vercel.app/mcp
Steps: https://slop-or-real.vercel.app/llms.txt
```

In the Claude or ChatGPT app, add `https://slop-or-real.vercel.app/mcp` as a connector. Then open a new chat and ask: "I want to give an AI agent $1,000 to trade perps on Hyperliquid. What happened to the ones that tried?" There is no login and no key. The server is read only. It has no wallet, sends no order and opens no link.

We tested the connection with Claude Code only. To run it on your own computer, see [`mcp/`](mcp/README.md). To use it without MCP, see the [skill](skill/SKILL.md).

## What it answers

**Your idea.** "I want an agent that copies smart money on Polymarket." Researchers [tried it](https://arxiv.org/abs/2610.34754) for 18 days. On paper, 283 copies made $44, but they lost $12 without the single best trade. With real money, 20 buys lost $3. The server holds [45 attempts](mcp/EVIDENCE.md) and [79 checked results](mcp/data/facts.json) like this one. Each has its sample, its source and its limit. Most are simulations or paper tests, and the answer says which. If nothing is near your idea, it says so.

**Your numbers.** It finds the size that pays a fixed cost, and says if a test result can be luck. For liquidity on Solana it also applies the gaps that we measured between a test and the chain.

**A post.** One real post says that Grok Bot turned $100 into $11,206 on Hyperliquid in 20.5 hours. The counts agree with each other, but the text gives no wallet address and does not say if costs are in. The server adds a result for comparison: in a contest in 2025, six AI models started with $10,000 each and four lost. Grok ended at $4,208.

For a post it also gives a verdict:

| Verdict | Meaning |
|---|---|
| `contradicted` | The numbers of the post do not fit together, or its code does something else |
| `not_shown` | Nothing breaks, but the proof is missing |
| `holds_so_far` | Nothing breaks and nothing that we ask for is missing. It does not mean "true" |

## Does it help?

We asked Claude real questions from public forums, with this server and without it. Two graders read each pair and did not know which answer was which.

| 37 questions about an idea | With the MCP | Claude alone |
|---|---|---|
| Votes (19 equal) | **41** | 14 |
| Questions won (6 ties) | **23** | 8 |
| Marks for a false statement | 2 | **0** |

- **On ideas, the graders prefer it.** In the test before this one, with 48 other questions, the votes were 44 to 34.
- **It failed our own rule both times.** We allowed no more false statements than Claude alone. In the two tests, 3 answers with the MCP had one, against 1 without it. They were wrong sums that the model made itself. **So check the sums yourself.**
- **On posts, it does not help a good model.** On 32 new posts Claude alone got 31 votes and the MCP 19. An older test with invented posts said the opposite.
- **On plans with a hidden error, not proven.** An agent alone caught 16 of 20 and with the server 18.

[All the tests, the rules and the limits](docs/idea-exam.md)

**About the stamp.** "Slop" on the page is our opinion of posts that show no proof. The checker says `not_shown` for all eleven. It says `contradicted` for none, and it does not prove fraud. We chose the posts on purpose: they are no random sample. [The numbers of each post](data/real-posts.json)

## Where it comes from

I gave a team of AI agents one month and €786 to find me an edge in DeFi. They checked 13.4 million liquidity positions on Solana, and I funded none of their strategies. Their last idea made $159 in 48 hours on paper. With all costs and capital counted, a later test made $6 in two days on $10,000.

The gaps, the attempts and more than half of the results in this tool come from that month. The others are from studies and public pages, with a link. [Read the story: Talked out of it](docs/story.md)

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
| [`docs/idea-exam.md`](docs/idea-exam.md) | The tests on real questions and real posts, with the results that failed |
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
