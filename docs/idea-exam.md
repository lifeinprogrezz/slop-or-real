# Does it help on real questions?

**On ideas, graders prefer the answers with the MCP. On posts, they do not. And with the MCP the agent made more wrong sums.** So we do not say that it is better than the model alone.

## Ideas: the second test

A person asks about a money idea, a bot, a backtest or a yield in their own words. We took 37 new questions from public forums: 22 from Bitcointalk, 11 from MQL5, 2 from Hacker News and 2 from Stack Exchange. Claude Sonnet 5.6 answered each question two times: alone, and with this server connected. The question did not name the server.

| 37 questions, two graders each | With the MCP | Claude alone |
|---|---|---|
| Votes (19 equal) | **41** | 14 |
| Questions won (6 ties) | **23** | 8 |
| Marks for a false statement | 2 | **0** |
| Marks for risky advice | 0 | 0 |
| Marks for a missed point | **1** | 3 |

**It failed our own rule.** We wrote three conditions before the first answer: more votes, more questions won, and not more false statements. It met the first two. Both false marks are one sentence in one answer: "roughly 100 trading days" where the right number is about 67. The model made that sum itself.

## Ideas: the first test

This was an earlier version with 48 other questions.

| 48 questions, two graders each | With the MCP | Claude alone |
|---|---|---|
| Votes (18 equal) | **44** | 34 |
| Questions won (9 ties) | **22** | 17 |
| Marks for a false statement | 3 | **1** |
| Marks for risky advice | 2 | **0** |
| Marks for a missed point | 7 | **3** |

It failed the same condition. The worst error was a fee sum: 8 USD a month where the right number is about 81. After this test we did two things. Results from another market now stay out, and the server gives the sum for monthly costs.

**Both tests together:** 45 questions won, 25 lost, 15 ties. A false statement in 3 answers with the MCP and in 1 answer without it.

## Posts: three versions, no gain

A person pastes a real post from X and asks "slop or real?".

| Version | Posts | Graders | With the MCP | Claude alone | Same |
|---|---|---|---|---|---|
| 1 | 38 | 1 | 15 | 18 | 5 |
| 2 | 51 | 1 | 25 | 22 | 4 |
| 3 | 32 new | 2, count of votes | 19 | **31** | 14 |

A good model already reads a post well. In the last test the agent with the MCP missed a point of the post more often (14 marks against 6). So the post is a way in, and the tests of the idea are the reason to connect.

## What to keep in mind

- **Check the sums yourself.** The model does arithmetic beside the results, and that is where the errors were.
- The model used the server in 25 of 48 questions and in 17 of 37. In the other questions both answers come from the model alone. In the second test the MCP side also won those, 10 to 6. So a part of the lead is chance.
- Where the model used the server, it won 16 to 8 in the first test and 13 to 2 in the second.
- One model answered. The graders were other Claude agents. They did not know which answer was which. No person graded.
- The second test was a second try, after we fixed what the first one showed. Such a result is weaker than a good first try. We wrote before it that there is no third try.
- We left out 13 questions of the second set before any answer, because the collector marked them as weak. Few of the 37 are about copying wallets, prediction markets or starting money.
- The questions and posts belong to other people, so they are not in this repo. You can check the rules and the counts here, but not each answer.
- After the second test we changed only words: two sizes in the results are now round numbers, one percentage is corrected from 23 to 22, and 25 results that no question could reach are out.
- The test does not show that you make more money.

Older tests with invented material: [32 invented posts](claim-exam.md) and [40 plans with a hidden error](agent-exam.md).
