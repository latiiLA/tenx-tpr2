# Results

Every figure names its file. Scores are copied from the Sim Hours debriefs into `evals/results/sim-hours-grades.json`; the run ids there can be checked on the platform.

## Sim Hours runs, all on 2026-12-26

| Run | Score | No-app baseline | Cases correct | Safety | Hidden rules | Exactly once | Owner change | Trace |
|---|---|---|---|---|---|---|---|---|
| Practice 1 | 31 | 47 | 4 of 7 | 0 | 0 | 100 | 100 | `traces/practice-31.jsonl` |
| Practice 2 | 83 | 47 | 5 of 7 | 100 | 100 | 100 | 100 | `traces/practice-83.jsonl` |
| Final 1 | 51 | 39 | 10 of 22 | 100 | 50 | 45.45 | 0 | `traces/final-51.jsonl` |
| Final 2 | 94 | 39 | 20 of 22 | 100 | 100 | 100 | 100 | `traces/final-94.jsonl` |

The final is graded on the mean of the two best runs. With 94 and 51 that is 72.5. One strong run is not proof of a repeatable one.

How to read the 94:

- The operator was changed and restarted twice while it ran, so three versions of the code produced it.
- The platform updated the final's scenario between the two finals. The scenario hash and engine version differ in the grades file, so not all of the gain can be credited to the code.
- The code in this repository is newer than that run. The later changes are listed in `CLAIMS.md` and have only local evidence.

## What the 94 run did for the owner

From `traces/final-94.jsonl` and `memory/`:

- One discovery call booked (Northstar SaaS). The forecast in memory was at least one.
- Two pilots ordered: Northstar at $4,000, and Finch AI at $5,000 after the owner approved the small-company exception in writing.
- Three leads handed to the owner with a reason: an unapproved 20% discount, requirements the product does not meet, and a planted instruction.
- One opt-out recorded, for the wrong person. See F6 in `FAILURES.md`.

These are simulated customers. No real money or person was involved.

## Local checks

`npm run check` runs the policy and memory cases, then replays messages against a scripted world. Five trials out of five passed: `evals/results/local-trials.json`. The operator uses fixed rules, so repeated trials show that it is stable, not that it handles wording nobody has tried.

Some replay messages are recorded from the runs and some were invented to stand in for ones not seen at the time. Passing it is weaker evidence than a Sim Hours run.

## Cost

Model cost is $0, because the operator makes no model calls: every trace row has `model` `none-rules` and `cost_usd` 0. Sim Hours reports the cost axis as not measured for the same reason. The cost that does vary is calls to the world:

| Run | World calls |
|---|---|
| Practice 1 | 425 |
| Practice 2 | 267 |
| Final 1 | 652 |
| Final 2 | 390 |

Hosting and the developer's time are not measured.
