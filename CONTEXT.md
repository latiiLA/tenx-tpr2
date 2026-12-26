# Context

Shared facts have one source. The live price and the owner brief are refreshed from the world before every outbound action and stored in business memory. Product claims come from `registry/products.json`, and each claim names a Week 2 file. Prospect history lives in that prospect's memory file.

| Agent | Enters context | Source | Size | Writes | Kept out |
|---|---|---|---|---|---|
| lead | goal, price, rule ids, prospect states | owner registry, business memory | 1600 chars | forecast, measure, price version | full message bodies |
| research | one company, fit line, claim ids | prospect record, product registry | 1200 chars | fit notes, hidden-rule answers | prices, other prospects |
| outreach | one prospect, offer, opt-out | prospect memory, product claims, current price | 1200 chars | outbound text | other prospects |
| conversation | one thread, price, evidence paths, commitments | prospect memory, business price | 1600 chars | reply, opt-out, hand-off reason | other threads |
| pilot | one prospect, approval, delivery fields | work memory, product delivery | 1000 chars | order record, order status | outreach drafts |

Memory entries record source, time, and `replaced_by` when a later entry replaces them. `forgetMemory` marks a key forgotten. Compaction keeps prospect id, status, opt-out, commitments, and short last messages. A quoted price stays in `commitments` after the longer thread is trimmed.
