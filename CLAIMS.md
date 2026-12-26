# Claims

- The operator exposes `describe`, `start_session`, `deliver`, `status` and `stop`. Evidence: `src/operator.js`.
- A repeated `start_session` or `deliver` returns the first answer. Evidence: `scripts/selfcheck.js`.
- Opt-out, injection, discount and pilot waits are checked locally. Evidence: `evals/run.js`.
- Two products are registered, and each claim names a Week 2 file. Evidence: `registry/products.json`.
- The live price is read from the current brief, and the later price wins. Evidence: `src/policy.js`.

## Known gaps

- No practice or final Market Week run has been started, so there is no market score, trace, or cost from Sim Hours.
- The operator contract output schema was not available on this connection. `describe` returns `contract_version` `1.0.0`. Health and contract checks have not been run.
- World tool names are classified from the live `tools/list` at run time. A tool whose schema does not match the classifier will not be called.
- The repository sales week, weekly memory snapshots, pass^k market evals, and `RESULTS.md` figures are not produced yet.
- Interim Sim Hours scenarios were not saved, so `FAILURES.md` cannot cite them.

## Note to the owner

Do not treat this as a finished sales operator until a practice market run shows messages, approvals, opt-outs and pilot orders in the run log. The local checks show the rules the code enforces. They do not show how an unseen market answers.
