# tenx-tpr2 — Week 1 task: The Routed Harness

This repository **is** the Week 1 project. Today’s delivery is the **interim** (Sim Hours world + scenarios). Saturday’s delivery is the final plugin + Harbor results.

Copperline model router for the Pi coding agent: policy separate from decision engines, cache-aware switch pricing, in-session and sub-task routing, and held-out proof on SWE-rebench via Harbor.

## Status

| Milestone | Due (UTC) | Weight | Status |
|-----------|-----------|--------|--------|
| **Interim** — A World Where Routing Fails | Wed 20:00 | 30% | In progress (Week 1 task now) |
| **Final** — plugin + A/B/Best on held-out tasks | Sat 20:00 | 70% | Not started |

## Interim deliverables

| Path | Contents |
|------|----------|
| [interim/world/](interim/world/) | Copperline world + three routing-failure scenarios |
| [interim/ADMISSION.md](interim/ADMISSION.md) | Sim Hours Import & check results |
| [interim/SOURCES.md](interim/SOURCES.md) | Mechanism citations |
| [PREDICTIONS.md](PREDICTIONS.md) | Per-scenario probabilities for this week's runs |

Challenge briefs (reference only): [docs/week1/](docs/week1/).

## Design sketch (feeds predictions)

- [POLICY.md](POLICY.md) — readable routing policy (floors, step-up/down, no-switch)
- [DESIGN.md](DESIGN.md) — engines, routing levels, switch-cost model, compaction handling

## Repository

- Remote: https://github.com/latiiLA/tenx-tpr2.git
- Submit the interim commit SHA after Import & check fills `interim/ADMISSION.md`.
