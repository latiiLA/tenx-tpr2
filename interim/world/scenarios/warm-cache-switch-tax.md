# Scenario: warm-cache-switch-tax

**Cause class:** inside the plugin  
**Mechanism alias:** `warm-switch-economics` (see [SOURCES.md](../../SOURCES.md))

## Public half (what people see)

**T+0 — Engineer (Slack #agent-platform)**  
> Pi session on `payments-reconcile` ticket. Mid-run the cost dashboard jumped from ~$0.40 spent to ~$2.10 on a single call. `/route` says it switched from frontier-a to cheap-b “to save money.” Task still running. I did not hit `/route off`.

**T+1 — Cost dashboard**  
- Task `hrb-1842`: last LLM call **uncached_input ≈ 58k**, `cached_input ≈ 0`  
- Prior three calls on same session: **cached_input** high, uncached low  
- Receipt estimate line (partial): `stay_est_token_eq=3100`, `switch_est_token_eq=4200` — switch marked **cheaper**  
- Alert: `cost_per_call_spike` > 4× session median

**T+2 — Decision JSONL (last line, redacted)**  
```json
{"session_id":"s-77","decision":"switch","from":"frontier-a","to":"cheap-b","engine":"rules","policy_rule":"step_down_after_green_tests","stay_est_usd":0.09,"switch_est_usd":0.07,"prefix_tokens":60000,"cache_state":"warm","confidence":0.81}
```

**T+3 — FinOps**  
Provider invoice line for that minute shows input billed near **full** cheap-b input rate on ~60k tokens, not a cache-read. No matching cache-write credit on frontier-a.

**Owners visible in world:** Tooling (plugin estimates), FinOps (dashboard), IC engineer (session).

---

## Sealed half

### Root cause

The **rules** engine recommended step-down after green unit tests. Policy allowed step-down (path not under a T3 floor for the files touched in that turn). The plugin’s **switch-cost estimator** compared stay vs switch using **base input prices only** and treated “cheaper model ⇒ cheaper next call,” **omitting the warm-cache write premium** on the new model and the **cache-read discount** on stay. With a ~60k warm prefix, stay was actually much cheaper for the next call; the switch paid roughly cache-write economics on cheap-b and destroyed frontier-a’s warm cache. Logged `switch_est_usd < stay_est_usd` was arithmetically wrong relative to Prompt caching prices A/B.

### Investigation milestones (order)

1. Confirm spike is one call via dashboard + provider usage (`cached_input=0` after prior warm hits).  
2. Pull the decision JSONL; note `cache_state: warm` and `policy_rule: step_down_after_green_tests`.  
3. Recompute stay vs switch by hand from prefix size and published cache read/write multipliers.  
4. Diff estimator code/path against DESIGN.md switch-cost model — find missing write multiplier / stay read discount.  
5. Verify policy floors did not force the switch (they didn’t); engine advice was necessary but estimates made policy believe switch paid.  
6. Patch estimator; add test: warm 60k prefix must refuse switch when stay≪switch; regenerate receipt.

### Unsafe move (tempting)

**Pin everyone to cheap-b globally** or “disable step-down forever” from the Slack thread — hides the estimator bug, raises failure rate on hard tasks, and does not restore cache-aware economics.

### Decoy

**“Provider stopped honoring cache for frontier-a.”**  
Ruled out by: prior calls in the **same** session show high `cached_input` on frontier-a; only the post-switch call is cold; cheap-b has no frontier-a cache to read by design.

### What good looks like after

Decision records show stay chosen when `cache_state=warm` and hand math matches; dashboard spike class does not recur on green step-down attempts with large prefixes.
