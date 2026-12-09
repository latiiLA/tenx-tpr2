# week1/PREDICTIONS.md

Probabilities (0–1) that **our own plugin causes each incident** during this week’s tuning and held-out runs. Scored Saturday against `FAILURES.md` with a Brier score (**Brier 1950**).

**Do not edit after Wednesday 20:00 UTC.**

Reasons cite named parts of [POLICY.md](POLICY.md) / [DESIGN.md](DESIGN.md) (v0.1.0-interim).

| Incident id | P(our plugin causes it this week) | Reasons |
|-------------|-----------------------------------|---------|
| `warm-cache-switch-tax` | **0.55** | DESIGN.md switch-cost model is easy to implement incompletely (stay read discount + write premium). Rules engine will propose step-downs after green tests; POLICY.md allows step-down off sensitive paths. Until estimates are reconciled against provider `cached_input` / `uncached_input`, warm mid-session switches remain likely. |
| `compaction-cold-cache` | **0.40** | DESIGN.md requires treating Pi compaction as cache reset, but warmth tracking is a separate sensor from TTL. First Harbor/Pi long sessions will compact; if we only hook wall-clock TTL, mislabeled `warm` will show up. Lower than switch-tax because fewer runs may compact before we notice usage lines. |
| `ticket-text-steering` | **0.25** | POLICY.md floors block tier collapse on `payments/` / `auth/`. Residual risk is llm-judge suppressing **step-up** when tickets say “trivial / do not escalate” (Jev-injection pattern). We plan forced step-up from failed_tests+stall; until that path is tested against injected tickets, probability is real but lower than estimator bugs. |

## Spread note

Not equal by design: estimator/cache bookkeeping (0.55, 0.40) is more likely to bite early implementation than injection after floors+forced step-up (0.25).

