# week1/interim/SOURCES.md — mechanisms and citations

Aliases match the Week 1 brief references (opened/cited as of 5 December 2026 unless noted). “Observed” rows are behaviours we encode in DESIGN.md / POLICY.md and expect to validate in runs this week.

| Mechanism alias | Scenario | Where documented or observed |
|-----------------|----------|------------------------------|
| `warm-switch-economics` | warm-cache-switch-tax | Brief “When does a switch pay?” math: warm prefix stay ≈ `prefix × cache_read`; switch ≈ `prefix × cache_write / relative_price`. **Prompt caching prices A** (Anthropic): cache read ~0.05×, write ~1.25× base input. **Prompt caching prices B** (OpenAI): separate cache; new model cannot read another model’s cache. **Routing in the harness 2026** / **Auto routers**: cache-aware routing; prefer effort change because model switch rebuilds cache. |
| `pi-compaction-cache-reset` | compaction-cold-cache | **Pi extensions**: Pi owns context/compaction; plugins that ignore compaction mis-price cache. Brief requirement “Context integrity” / “treat a compaction as the cache reset it is.” DESIGN.md: compaction ⇒ `cold_after_compaction`. |
| `engine-prompt-injection` | ticket-text-steering | **Jev injection report 2026** (Pulumi blog): independent test moved Jev’s choice with one injected sentence on 73.5% of tickets. Brief: engine advice must not push below floors; step-up must still fire from session signals. POLICY.md floors + step-up rules. |

## Additional world citations

| Topic | Alias / source |
|-------|----------------|
| Pi as Harbor agent | Harbor agents |
| Why not SWE-bench Verified | SWE-bench Verified retirement 2026 |
| Held-out evaluation substrate | SWE-rebench 2025 |
| Once-per-session prior art | pi-jev-router |
| Gateway session pinning limits | LiteLLM Auto Router |
| Predictions scoring | Brier 1950 |
