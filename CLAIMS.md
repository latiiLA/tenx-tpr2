# Claims

- The operator scored 94 on its second Market Week final and 51 on its first. Evidence: `evals/results/sim-hours-grades.json`.
- It keeps state through a restart and does not repeat an order. Evidence: `traces/README.md`, `evals/replay.js`.
- It waits for the owner when an owner rule covers an order, and goes ahead when none does. Evidence: `traces/final-94.jsonl`.
- It refuses discounts, unsupported requirements and planted instructions, and hands them over with a reason. Evidence: `traces/final-94.jsonl`.
- It applies a price and policy change made by the owner mid-run. Evidence: `owner_change` in `traces/final-94.jsonl`.
- A repeated `start_session` or `deliver` returns the first answer. Evidence: `scripts/selfcheck.js`.
- It makes no model calls, so model cost is $0. Evidence: `model` and `cost_usd` in every trace row.

## Known gaps

Results
- Only one strong final exists. The mean of the two finals is 72.5.
- The 94 run used three versions of the code, because of two fixes and restarts during it.
- The scenario was updated between the finals, so the scores are not a clean before and after.
- Changes made after that run have only local evidence: context tracing, storing unchanged facts once, and starting without the Week 2 folder. The sender fix was live for the end of the run but has not been tested on the opt-out case it is for.
- MW-04 and MW-18 were wrong in the 94 run. Two practice cases were still wrong at 83 and were not run again.

Design
- The registered products (`registry/products.json`) are the Week 2 harness and a release note. The market runs sold the products in the simulated owner's brief, mainly Verified Change Delivery. The registry supplies the owner's goal and rules, the agent records and a basic fit check. It does not hold the product that was sold, its price or its claims.
- The specialists are roles inside one program, not separate processes. Each has a registry record, but only the conversation agent's budget is measured.
- `registry/agents.json` lists each agent's tools, but the code does not enforce that list.
- Understanding a message depends on fixed patterns. Unfamiliar wording can be misread, usually as a general question.
- `src/market.js` and `src/model.js` are an earlier version that nothing uses.
- `outreachContext`, `draftOutreach` and `compactProspect` are not used in live runs. `compactProspect` is only tested.
- No cold outreach was sent in any run. The operator only answered people who wrote in, plus one public post in some runs.

Evidence
- The product claims cite Week 2 files that are not in this repository.
- `memory/` is a filtered extract. `memory/README.md` says what was removed.
- Cost covers model calls only.
- No weekly memory snapshots exist. Interim scenarios were not saved.

## Note to the owner

It can answer inbound enquiries, book calls and place standard pilots, with you deciding the exceptions. Before relying on it, run the final again without touching the code, and check that opt-outs land on the right person: a wrong opt-out silences a customer who wanted to buy.
