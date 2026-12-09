# DESIGN.md — Routed Harness (interim sketch)

At most two pages. Final implementation may refine; predictions cite these named parts.

## Engines and shared interface

```text
suggest(context) -> { model_id, effort, confidence, rationale, features }
```

- **Engine LLM (e.g. Jev or hosted judge):** reads task summary, recent tool outcomes, path hints; returns advice + confidence. Advises only.
- **Engine Rules (no LLM):** scores session features (failures, stalls, path floors, prefix size, cache age) with fixed weights; returns advice + confidence.

Policy loads once; engines swap by config id without editing `POLICY.md` rules. Policy floors and no-switch rules always run **after** `suggest`.

## Routing levels

| Level | When | Context the work receives | Cost note |
|-------|------|---------------------------|-----------|
| In-session | Before each LLM call | Full Pi history (Pi-owned); plugin does not rewrite the request body | Switch pays cache-write on warm prefix |
| Sub-task | Fresh child context with written spec | Spec assembled by plugin (goal, constraints, files, failing tests); not full parent history | Cache starts cold — cheap moment to pick model |

Pi has no built-in sub-agents; child runners follow Pi extension examples. Plugin assembles context **only** for sub-task specs; elsewhere Pi owns compaction and history.

## Switch-cost model

Before any model change, estimate next-call cost for **stay** vs **switch**:

- Inputs: prefix tokens, cache warm? (`now - last_call < provider_cache_ttl` and no compaction since), input/output prices, cache-read multiplier, cache-write multiplier
- Stay (warm): roughly `prefix * cache_read_mult * model_input_price + expected_output_cost`
- Switch (warm→new): roughly `prefix * cache_write_mult * new_model_input_price + expected_output_cost` (new model cannot read old cache)
- Cold cache (idle expiry, compaction, new sub-task): switch and stay both pay uncached input; compare base prices only

Log estimate in the decision record. After the call, log provider-reported cached/uncached tokens for reconciliation.

## What a switch loses

- Pi drops another model's thinking blocks after a switch
- Tool/reasoning formatting can differ across providers
- Warm prompt cache of the previous model is unusable

## Compaction

Pi compaction is a **cache reset**. After compaction: treat prefix as cold until a new cache is written; recompute stay/switch with cold economics; record `cache_state: cold_after_compaction` in the JSONL line.

## Model change timing

Hypothesis for final week: `pi.setModel` / model select takes effect on the **next** LLM call. We will confirm with a Harbor/Pi trace (decision record → next provider request model id) and document the test in the final `DESIGN.md`.

## Visibility

- One JSONL decision record per choice (engine I/O, policy rule, stay/switch estimates, usage, outcome)
- `/route` explains latest decisions in plain words
- End-of-task receipt: model mix, cost, cache hit rate, estimated cost if pinned to A
- `/route off` kill switch
