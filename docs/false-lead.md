# The false lead

**Question:** do some liquidity providers keep winning? If they do, you can study them and follow them.

**Test:** rank the operators in one period. Take the top 10%. Compare them with similar operators in the next period. The edge counts only if the low end of the estimate (the one-sided 95% lower bound) stays above 0 on two measures.

![The lower bounds were above 0 in test 1 and below 0 in test 2](img/3-false-lead.png)

## Test 1: it looked real

One group passed: narrow ranges on Orca and Raydium, held for one day or more. Its lower bounds were +43.2 and +55.0 basis points of capital-time a day, with p = 0.020. It was one of 9 rows with enough data to judge, and the same group failed in a second window (p = 0.42). So it was a lead, not a result.

## What was wrong

1. **Labels from the future.** The first report had noted the date of the labels, but not the problem. A red-team agent saw what it meant. A position still open at the end of the ranking period got its label from later events. Those events were inside the period that the test then judged.
2. **A shortcut that was too rough.** We knew that the Raydium decoder counted fees as part of the withdrawal. A check of 3,000 positions against the chain showed that the error was over our limit. The median error was 7.89 basis points, against a limit of 5. After the fix it was 0.0001.

## Test 2: the gate came first

Before any agent read the new data, we wrote [the gate](rules/persistence-gate.md): both lower bounds above 0, with 30 operators or more, or the lead closes. Then we fixed both faults and ran the test on an earlier period that no agent had read.

The top 10% held 82 operators. The lower bounds were −54.4 and −18.8. The lead closed.

We do not know how much of test 1 came from each fault. The clean test says only that the edge did not hold.

Outputs: [`test-1.json`](../data/persistence/test-1.json) (group `S6`, window `C`) and [`test-2.json`](../data/persistence/test-2.json) (group `S6`, window `A`). Code: [`null.py`](../code/persistence/null.py).
