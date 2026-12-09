# Week 1 interim — status vs official ask

Due: **Wednesday 20:00 UTC**. Weight: 30%.

## Checklist

| Ask | Path | Status |
|-----|------|--------|
| 1. World (Pi, plugin, providers, caches, CI, dashboard, owners) | [world/WORLD.md](world/WORLD.md) + [world/code/](world/code/) → [world/dist/](world/dist/) | **Coded + JSON emitted** |
| 2. ≥3 incidents (≥1 plugin, ≥1 Pi/provider) | [world/incidents/](world/incidents/) + `world/dist/incidents/` | **Coded + JSON emitted** |
| 3. Public + sealed halves | each incident `.md` | Drafted |
| 3b. Sim Hours Admission | [ADMISSION.md](ADMISSION.md) | **Blocked** — Sim Hours down |
| 4. Played (you + baseline agent) | [PLAYS.md](PLAYS.md) | Scaffold only — needs Sim Hours |
| 5. Predictions | [../PREDICTIONS.md](../PREDICTIONS.md) | Drafted — freeze after deadline |
| 6. Interview | Parrot | After submit |

## Blocked on Sim Hours

Platform message: “Your Sim Hours progress could not be loaded” / HTTP 502.

When it returns:

1. Author → Import & check world + 3 incidents → fill `ADMISSION.md`  
2. Play each yourself → record in `PLAYS.md`  
3. Run baseline agent (name agent + model) → record debrief + what it did that you did not  
4. Commit and submit SHA on Tenx assignment 12677  

## Realism score 5 note

Need ≥1 incident tied to behaviour **observed in our own runs**. Mechanisms today are documentation-cited; first smoke (warm cache stay/switch vs provider usage) should be logged into `SOURCES.md` when Pi is runnable.
