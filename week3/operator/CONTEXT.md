# Context

Shared facts have one source. The live price and the owner brief are refreshed from the world before every outbound action and stored in business memory. Claims sent to a prospect come only from the evidence catalogue in the owner's world, and each carries its evidence id. Prospect history lives in that prospect's memory file.

| Agent | Enters context | Source | Size | Writes | Kept out |
|---|---|---|---|---|---|
| lead | goal, price, rule ids, prospect states | owner registry, business memory | 1600 chars, not measured | forecast, measure, price version | full message bodies |
| research | one company, fit line, claim ids | prospect record, product registry | 1200 chars, not measured | fit notes, hidden-rule answers | prices, other prospects |
| outreach | evidence post; cold messages are gated | evidence catalogue | 1200 chars, not measured | outbound text | other prospects |
| conversation | one message, price, matching claims, commitments, opt-out | the event, business price, evidence catalogue | 3200 chars, traced | reply, opt-out, hand-off reason | other threads |
| pilot | one prospect, approval, delivery fields | work memory, product delivery | 1000 chars, size traced while waiting | order record, order status | outreach drafts |

Memory entries record source, time, and `replaced_by` when a later entry replaces them. A value that has not changed is not stored again. `forgetMemory` marks a key forgotten and `compactProspect` shortens a record while keeping its commitments; both are tested but not used in live runs.

Each message leaves a `context` row in the trace with its size and contents. In `traces/local-replay.jsonl` the 12 messages used 282 to 540 characters. The Sim Hours traces were recorded before this row existed, so they do not show it.
