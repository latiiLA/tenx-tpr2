# Memory from the 94 run

This is an extract of what the operator remembered during final 2 (2026-12-26, 18:32 to 19:33 UTC). The live store is `data/memory/`, which is not in the repository.

- `business/` holds facts shared by every agent: the brief, the price, the owner's answers and the owner's change.
- `prospect/` has one file per person, so one customer's history cannot leak into another's.
- `work/` records sends and orders.

Each entry has its source, its time and `replaced_by`, the time a newer value took over.

What was removed: entries from earlier runs and local tests, and entries that repeated the value before them. The run wrote 146 entries, 53 of them the owner's brief, and 50 remain here. Nothing else was edited.

All people and companies are fictional and come from the simulation.
