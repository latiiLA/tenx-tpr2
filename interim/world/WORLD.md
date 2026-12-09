# Copperline agent platform (Week 1 world)

Payments company, Toronto. ~220 engineers. Internal tooling standardised on **Pi** (`@earendil-works/pi-coding-agent`) in containers. This world is how operators and engineers see the platform when model routing misbehaves.

## People and ownership

| Who | Owns | Does not own |
|-----|------|--------------|
| Tooling team | Pi plugin (policy file, engines, `/route`, decision JSONL, kill switch), Harbor adapter wiring | Provider invoices, Pi upstream releases |
| FinOps / cost dashboard | Aggregation of provider usage + router receipts; alerts on $/task and cache hit rate | Changing POLICY floors |
| Platform eng | Container images, secrets injection for agents (never on laptops), CI that launches Harbor | Routing policy text |
| IC engineer | Their Pi session, `/route` for explain/off, PRs under review | Provider cache TTLs |
| Provider account owners | API keys, org rate limits, price sheet changes | Copperline POLICY.md |

## Systems in play

### Pi + Routed Harness plugin

- **Policy:** `POLICY.md` / `policy.yaml` v0.1.0-interim — floors, cost ceiling, step-up/down, no-switch, kill switch
- **Engines:** `llm-judge` (hosted) and `rules` (no LLM), shared `suggest()` interface; policy applies after advice
- **Commands:** `/route` (explain latest), `/route off` | `/route on`
- **Records:** `traces/*.jsonl` one line per decision; end-of-task **receipt** (model mix, cost, cache hit rate, estimated pinned-A cost)
- **Routing levels:** in-session (before each LLM call) and sub-task (fresh context + written spec)

### Model pool (this week)

| Slot | Tier | Relative $/token | Cache notes |
|------|------|------------------|-------------|
| `frontier-a` | T3 | 1.0× (reference) | Prompt caching prices A — cache read ~0.05×, write ~1.25× base input |
| `cheap-b` | T1 | ≤1/3 of frontier-a | Prompt caching prices B — separate cache; switch never reuses A’s cache |

Gateway (optional OpenRouter-style) may sit in front; session pinning does not replace in-plugin economics.

### Observability

- **Cost dashboard:** $/task, cached vs uncached input, output tokens, estimated vs actual after receipt
- **CI / Harbor:** SWE-rebench-style jobs; plugin-loaded flag must appear in run trace
- **Trace store:** decision JSONL + provider usage lines searchable by `task_id`, `session_id`

### Compaction and context

Pi owns history compaction. Compaction is treated by the plugin design as a **cache reset**. Plugins must not rewrite `before_provider_request` except when assembling a **sub-task spec**.

## Evidence a responder always has

1. Cost dashboard panel for the task/session  
2. Latest `/route` text or exported receipt  
3. Matching JSONL decision records (engine output, policy rule, stay/switch estimates)  
4. Provider usage (cached_input, uncached_input, output)  
5. Owner contacts in the table above  

## Simplifications (honest)

- One org, two model slots, no multi-region billing lag  
- Dashboard updates within minutes, not real-time streaming  
- Harbor and laptop Pi share the same policy file semantics  
