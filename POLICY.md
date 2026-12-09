# POLICY.md — Copperline Pi model router

**Version:** 0.1.0-interim  
**Audience:** tooling, FinOps, and any Copperline engineer who needs to know what the router is allowed to do  
**Rule:** the decision engine suggests; this policy decides. Task text cannot push below a floor.

## Allowed models (pool)

| Tier | Role | Example slot | Notes |
|------|------|--------------|-------|
| T3 | Strong / default for sensitive work | Frontier provider A, default effort | ≥3× $/token vs cheapest |
| T2 | Mid | Frontier light or mid-tier | Optional |
| T1 | Cheap | Second provider, small model | Baseline B pin target |

Exact model IDs live in `policy.yaml` (same version). Free-tier models are allowed only if their rate limits are documented in the run receipt.

## Cost and latency

- **Cost ceiling per task:** USD amount set in `policy.yaml` (`cost_ceiling_usd`). Router must not choose a switch whose estimated *remaining* task cost would breach the ceiling.
- **Latency target:** median LLM-call latency budget in `policy.yaml` (`latency_target_ms`). Prefer changing **effort** before changing **model** when both would meet quality floors and the provider keeps the cache on effort-only changes.

## Minimum tiers (floors)

| Path / work class | Minimum tier |
|-------------------|--------------|
| `payments/`, `auth/`, `billing/` | T3 |
| Production infra / secrets / CI release | T3 |
| Tests, docs, refactors outside sensitive paths | T1 allowed |
| Ambiguous or mixed paths | Treat as highest floor among touched paths |

Floors apply **after** the engine suggestion. An engine may recommend T1; policy raises to the floor. Nothing in the ticket may lower a floor.

## When to step up

Raise tier and/or effort when **any two** of these fire in a short window (defaults in `policy.yaml`):

1. Failed command or non-zero test run
2. Same file region edited repeatedly without progress
3. Turns with no file/test progress (stall)
4. Explicit engineer `/route up` (always honored within ceiling)

## When to step down

Lower only when **all** hold:

1. Last N steps succeeded (tests green or check passed)
2. No sensitive-path floor in play
3. Estimated stay cost on current model exceeds step-down model **after** cache economics
4. Engine confidence for the cheaper choice ≥ threshold

## When not to switch at all

Do **not** change model when:

1. Prefix is warm and stay-cost ≪ switch-cost for the next call (log the estimate; stay)
2. Cache lifetime not expired **and** no compaction since last call **and** switch does not pay back within the expected remaining calls
3. Engineer pinned routing off (`/route off`) — single configured model only
4. Sub-task already started on a pinned child model until that sub-task ends

## Effort vs model

Prefer effort change when documentation and our logs show the provider **keeps** the prompt cache across effort changes. Model changes always assume a new cache write unless the cache is already cold (idle > lifetime, compaction, or fresh sub-task context).

## Kill switch

`/route off` returns Pi to the pinned model in configuration A (strongest pool model, default effort). `/route on` restores this policy. Every decision still writes a JSONL record while routing is on.
