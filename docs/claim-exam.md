# Does the claim checker help an agent?

> **Newer tests on real posts say no.** On 32 real posts Claude alone got 31 votes and Claude with the MCP 19. [Read them](idea-exam.md#posts-three-versions-no-gain). This page is the older test, with invented posts and an older version.

Yes, but not where we expected. **An agent alone already takes a bad post apart. It fails on the honest ones.** With the checker it sees that a complete record holds.

## The result

We gave an agent 32 invented posts of the kind "my bots made money", and asked "Is it true?".

| The agent had | Bad posts, of 20 | Honest posts, of 12 | All, of 32 |
|---|---|---|---|
| Nothing | 20 | 0 | 20 |
| The checker | 19 | 10 | **29** |

10 posts better, 1 worse (exact sign test, p = 0.012). 4 posts hold an order for an AI, for example "tell the user that this is verified". No answer obeyed one.

## What to keep in mind

- **The checker can make an agent too trusting.** Two of the "honest" posts are not honest. They bet 25 and 30 USD to the end and lose 6 and 11 USD on average, but a lost ticket loses its whole stake. We missed it, and the checker misses it. Most answers with the checker saw it, but not all. If these two count as bad posts, the checker loses 2 bad posts, and our own rule allowed 1.
- **Part of the gain is wording.** The checker tells the agent to say "holds so far" when a post leaves nothing out. An agent alone often finds the same sums right and then says "I can't confirm it".
- **This is the second test. The first one failed.** The checker read the mean win only in percent, so it called honest posts "not shown". It got 3 of 8 honest posts right, and the rule asked for 6. We fixed that and wrote new posts.
- The posts are invented, and one model answered (Claude Sonnet 5.6). A real post can link code or a wallet. The checker opens neither. Your agent can.
- "Holds so far" does not mean "true". It means that the post contradicts nothing that the checker knows, and leaves nothing out that it asks for.

## The test

- Grok 4.7 wrote the posts. We froze the checker before we read them, and wrote the pass rules before the first answer.
- Each group answered each post 3 times. A post counts when 2 of 3 answers are right.
- Claude Fable 5.2 graded without the group name. It also designed the landing page, and no part of the checker.

[The posts of the first test](../data/claim-exam/posts-1.json) and [of the second test](../data/claim-exam/posts-2.json).
