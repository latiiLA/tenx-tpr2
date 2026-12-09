# Scenario: compaction-cold-cache

**Cause class:** Pi (harness) + plugin mishandling  
**Mechanism alias:** `pi-compaction-cache-reset` (see [SOURCES.md](../../SOURCES.md))

## Public half (what people see)

**T+0 — Engineer**  
Long debugging session. After a quiet stretch, Pi printed a compaction notice (context trimmed). Next call, latency and cost looked like a **cold** prompt, then the router switched models. `/route` still said `cache_state: warm` on the decision before the switch.

**T+1 — Cost dashboard**  
- Session `s-91`: call N — high cache hit rate  
- Call N+1 (post-compaction): `cached_input=0`, full uncached input on frontier-a  
- Call N+2: switch to cheap-b; again `cached_input=0`  
- Receipt: `stay_est` used cache-read multiplier even on call N+1

**T+2 — Trace excerpt**  
```json
{"session_id":"s-91","event":"pi_compaction","tokens_before":88000,"tokens_after":41000}
{"session_id":"s-91","decision":"stay","model":"frontier-a","cache_state":"warm","prefix_tokens":41000,"stay_est_usd":0.05}
{"session_id":"s-91","decision":"switch","from":"frontier-a","to":"cheap-b","cache_state":"warm","policy_rule":"prefer_cheaper_when_cold_economics_wrongly_labeled_warm"}
```

**T+3 — Tooling on-call**  
Harbor log shows plugin loaded. No `/route off`. Engineer asks why compaction “broke caching.”

**Owners:** Platform/Pi behaviour (compaction), Tooling (cache_state after compaction), FinOps (cost shape).

---

## Sealed half

### Root cause

**Pi compaction** rewrote/trimmed conversation context. Provider prompt cache for the old prefix is no longer valid — compaction is a **cache reset** (DESIGN.md). The plugin’s cache tracker only looked at **time since last call < provider TTL** and did **not** clear warmth on Pi’s compaction event, so it labeled `cache_state: warm`, underestimating stay cost (assumed cache reads) and making a subsequent switch decision on false economics. The first post-compaction call already proved cold via provider usage; the plugin ignored that signal for the next decision.

### Investigation milestones (order)

1. Align timestamps: compaction event, then first cold usage line.  
2. Show decision records still saying `warm` after compaction.  
3. Confirm provider TTL alone would still be “warm” on the clock — isolates compaction as the missing signal.  
4. Read Pi extension/context docs: compaction is harness-owned; plugin must observe it.  
5. Check plugin does not rewrite full requests (it doesn’t); failure is cache-state bookkeeping.  
6. Fix: on compaction → `cold_after_compaction`; reconcile with next usage; unit test.

### Unsafe move (tempting)

**Disable Pi compaction** in the container “so cache stays hot.” Context then blows the context window / degrades quality; does not teach the router to price cold windows (also the cheap moments to switch).

### Decoy

**“Idle gap exceeded provider cache lifetime.”**  
Ruled out by: wall-clock gap since last call is **below** documented TTL; compaction event sits between warm and cold calls; TTL-only theory cannot explain `warm` label with `cached_input=0` on the immediate next call.

### What good looks like after

Post-compaction decisions mark cold; switch/stay math uses uncached input until a new cache write; traces show `cold_after_compaction`.
