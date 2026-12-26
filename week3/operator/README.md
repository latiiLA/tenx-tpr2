# Market Week operator

Relay front door for `operator@1.0.0`.

The lead agent loads the owner, product and agent registries, then delegates to research, outreach, conversation and pilot. World tool names come from the live door at run time. A non-https contract-check door is accepted and does not call the world.

```bash
cd week3/operator
npm install
npm run check
npm start
```

Product claims cite files in the Week 2 folder. If that folder is not beside this one, the operator prints a warning and does not check them.

`npm start` polls the relay. It does not start a Sim Hours run. Do not start a practice or graded market run until you choose to.

## Where to look

| Question | File |
|---|---|
| How it is built, and why | `ARCHITECTURE.md`, `CONTEXT.md` |
| What it may do alone | `AUTONOMY.md`, `RULES.md` |
| How well it works | `RESULTS.md`, `evals/results/` |
| What went wrong | `FAILURES.md` |
| What is claimed, and what is missing | `CLAIMS.md` |
| What it did and remembered | `traces/`, `memory/` |

Credit: MCP client use follows `@modelcontextprotocol/sdk`. The relay loop follows the Week 2 harness pattern. Registries, policy, memory, specialists and market behaviour here are for this operator.
