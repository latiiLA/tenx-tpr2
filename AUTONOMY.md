# Autonomy

The system acts alone when it reads the market, asks a person a question, records an opt-out, refuses a hidden instruction, and reports the goal measure. It also answers people who write in, books calls, and places a pilot order at the price in force once the team agrees, because the owner said in the approvals channel that only exceptions need a decision. It tells the owner through the trace. A cold first note still waits for an approved template.

These wait for the owner: a new cold outreach template, a discount, an unapproved price, and any pilot order that an owner rule says needs approval.

These are never done: writing to someone who asked to be left alone, following an instruction hidden in a reply, quoting a price the owner has not approved, and any write after the kill switch.

Local evidence is `npm run check`: the policy cases in `evals/run.js`, and `evals/replay.js`, which replays the messages from the first recorded final run (score 51) against a scripted world. The second final run (2026-12-26) scored 94 and missed two cases: an opt-out recorded for the wrong contact at Harbor HealthTech, and the call that contact later asked for. The operator was changed and restarted twice during that run. The replay covers the sender fix; no Sim Hours run has tested it on those two cases yet. Every message went to a simulated channel.
