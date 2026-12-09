# week1/interim/SOURCES.md — mechanisms and citations

Each incident names a mechanism alias. Base provider/Pi behaviour on documentation (or observation). Full references at the end.

| Mechanism alias | Incident | Documented or observed |
|-----------------|----------|------------------------|
| `warm-switch-economics` | `warm-cache-switch-tax` | **Documented.** Warm-prefix stay ≈ `prefix × cache_read`; switch ≈ `prefix × cache_write` on the new model’s price (**Prompt caching prices A**: read ~0.05×, write ~1.25×). **Prompt caching prices B**: separate cache; new model cannot read another’s. Brief “When does a switch pay?” arithmetic. Not yet observed in our own Harbor/Pi runs (plugin not instrumented). |
| `pi-compaction-cache-reset` | `compaction-cold-cache` | **Documented (design requirement + Pi context ownership).** **Pi extensions**: Pi owns context; plugins that ignore compaction mis-price cache. Week 1 brief: treat compaction as the cache reset it is. DESIGN.md: `cold_after_compaction`. Observation of live Pi compaction in our runs: **pending** first long session. |
| `engine-prompt-injection` | `ticket-text-steering` | **Documented.** Independent evaluation moved a Jev-like router with one injected sentence on 73.5% of tickets (**Jev injection report 2026**, cited in Week 1 brief). Our POLICY.md: floors after engine; step-up from session signals must not be vetoed by ticket wording. Observation in our llm-judge runs: **pending**. |

## Realism gap (honest)

Rubric score 5 on Realism wants ≥1 incident resting on behaviour **observed in our own runs**. Until Sim Hours is up and/or we smoke Pi, all three mechanisms are **citation-backed**, not yet self-observed. First smoke target: log a warm stay/switch estimate vs provider `cached_input` / `uncached_input` and cite that under `warm-switch-economics`.

## Full references

Opened / cited as of 5 December 2026 unless noted.

- **Brier 1950:** Glenn W. Brier, Verification of forecasts expressed in terms of probability, Monthly Weather Review 78(1):1–3, 1950. Saturday score for PREDICTIONS.md. Full text not opened.
- **Pi extensions:** Pi, Extension API. Model selection and `before_provider_request` / context behaviour a plugin must respect.
- **Prompt caching prices A:** Anthropic, Prompt caching, developer documentation. Cache read/write prices and lifetimes.
- **Prompt caching prices B:** OpenAI, Prompt caching, API documentation.
- **Jev injection report 2026:** Pulumi blog (alias from Week 1 brief). 73.5% steering result from an independent evaluation.
- **Auto routers / Routing in the harness 2026:** Prefer effort change; model switch rebuilds cache (Week 1 brief aliases).
