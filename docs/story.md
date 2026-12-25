# Talked out of it

The story behind [Slop or real?](../README.md). I gave a team of AI agents one month and €786 to find me an edge in DeFi. They checked 13.4 million liquidity positions on Solana. The best thing they did was talk me out of it.

![13.4 million positions, 32 days, 786 euros, 146 decisions, 0 strategies funded](img/1-count.png)

## The short version

1. **No strategy got real money.** 32 days, 146 logged decisions, 66 logged corrections, 0 funded. These are the counts at the close. Correction 67 came after it: the first draft of this story told the DOGE-SOL result wrong.
2. **69% of positions did not lose to holding. Half of the wallets did.** 30.9% of closed positions ended below holding the tokens. By wallet, with open positions included, it is 51.6%. The median position beat holding by 0.011%, before network fees, and two of three positions lasted under one hour. 91% of the positions are on Meteora. If each position paid 10 cents to the network, 59.6% would end below holding. Weighted by deposit, 41.1% ended below holding. [The data](../data/lp-vs-hold/README.md)
3. **The best lead was false.** It had p = 0.02 and two data faults. An agent with one job, to attack the work, showed why the first one mattered. With both fixed and on data no agent had seen, the edge did not hold. [The story](false-lead.md)
4. **The last idea shrank each time we made it more real.** $159 in 48 hours on a $2,000 deposit in the first paper test. $6 in two days on $10,000 with the stock and cash that it needs in place. [The story](last-idea.md)
5. **Two other paper lines passed their bar and got no money.** A hedged range on DOGE-SOL passed 4 of 4 live weeks, but only 2 of 6 weeks in a replay of the past. A stablecoin pool passed at $50,000 and failed at $10,000. [The full results](everything-we-tried.md#the-two-lines-that-passed)

## What I would copy for any agent project

- **Write the pass rule before you see the data.** Commit it, so that the time is on record. Our commits are in the private repo, so here you must take the dates on trust. Two examples: [the persistence gate](rules/persistence-gate.md) and [the stock-gap curve](rules/stock-gap-curve.md).
- **The author must not be the only checker.** One agent builds, another attacks. [What the red team found](rules/red-team-findings.md)
- **Ask several models the same question, blind.** Three models gave 0.15, 0.35 and 0.50 for the number that moved the last idea most. A fourth compared it with market data and got 0.65 to 0.69. With one model you never see that gap.
- **Log each wrong number.** A correction is a file entry, not a quiet edit.
- **Cap the spend and watch the agents.** The agents stopped one night for almost 24 hours. After that a watchdog sent me an email when no agent was at work.
- **Do not fund what fails the rule.** The last idea made money on paper, failed its rule and got no money.

![Me, builders, red team and blind models](img/2-team.png)

## Read this before you quote it

- €786 is what I paid for data, servers and about €58 of SOL for a network test. About €85 of it is unused server credit. It leaves out my AI subscriptions. The euro figures are estimates, because some bills were in dollars.
- Paper results come from quotes, not from real fills.
- "Below holding" compares a position with the same tokens kept in a wallet. It is not profit in dollars.
- This is a record of one project. It is not financial advice.

## Who did what

I set the goal, chose what to follow and made the final calls. Claude agents did most of the research, code and writing, this story included. Grok, Gemini and Composer did blind designs, builds and checks in the last phase. The red team was a separate Claude agent, so it was not fully independent.
