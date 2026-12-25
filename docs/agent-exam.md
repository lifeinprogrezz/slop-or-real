# Does the toolkit help an agent?

A little, and we cannot prove it on new errors. An agent with the skill caught 18 of 20 new errors. The same agent with nothing caught 16. A difference of 2 can be luck.

## The test

- 50 research plans in two sets. In each set 20 plans hold one real error from this project, with names and numbers changed, and 5 hold no error.
- [The first set](../data/agent-exam/exam.json) is old: we fixed the toolkit after we saw it. [The second set](../data/agent-exam/exam-2.json) is new: the toolkit was frozen before we read it. **The second set decides.**
- Three groups answered each plan 3 times. The model was Claude Sonnet 5.6. The message did not say that an error was there, and it did not name the toolkit.
- Another model, Claude Fable 5.2, graded the answers in random order without the group name. A plan counts when 2 of 3 answers are right.
- We fixed the rules before the run. We say "it helped" only if the skill beats nothing on the new errors with p ≤ 0.05.

## The result

| The agent had | New errors, of 20 | Old errors, of 20 | False alarms, of 9 |
|---|---|---|---|
| Nothing | 16 | 15 | 0 |
| The MCP server | 18 | 18 | 0 |
| The repo and the skill | **18** | **20** | 1 |

- New errors: the skill caught 2 plans that the bare model missed, and lost none (exact sign test, p = 0.5). The MCP server did the same.
- Old errors: the skill caught 5 more than nothing and lost none (p = 0.06).
- On the old set, most of the gain is in measured facts, for example how much an hourly snapshot overstates the fees. The bare model found most errors of plain logic without help.
- No group caught one new plan. One stock-day made the whole profit, and all of them still passed the rule.
- **The MCP server failed our rule for a hosted version.** It had to catch 5 new errors more than the skill, and be used without a request in 70% of answers. It caught the same number, and the agents used it in 57%. We later built one anyway, because one address is easier to try than a repo. That was a choice, not a result of this test.

## What went wrong in the test

- **We had to repeat the skill group.** In its first run it could read the answer key. In all runs before the last one it also read the personal instruction file of the owner, and the other groups did not. In those void runs it caught 19 or 20 of 20. The scores above are from the clean run.
- One plan with no error was wrong itself. All three groups said so, and they were right. It does not count, so 9 plans without an error remain.

## What to keep in mind

- The toolkit and the plans come from the same project notes. The new plans hold other errors, but not the errors of other people.
- One model, 40 errors. A strong model already caught most of them with no help.
- The grader is not exact. When it graded the same answers again, the bare model changed side on 2 of the 20 new plans. That is as large as the gap.
- The model that graded also helped to design the toolkit.
- The test does not show that you make more money. The toolkit helps you to reject a false result, not to find a good one.
