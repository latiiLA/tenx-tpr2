# Architecture

The operator is a lead agent plus four specialists: research, outreach, conversation and pilot. They are records in `registry/agents.json` and run from one executor in `src/lead.js`. The lead keeps the goal, the current price and one-line prospect states. Research sees one team and the product fit. Outreach covers unprompted messages, which are gated and were not used beyond one public post. Conversation sees one thread, the approved price and evidence paths. Pilot sees one agreed pilot and its approval.

Work moves on events. `start_session` opens the world door, and asks the owner's operations and finance people first for rules the brief left out. A reply, an approval, a booking change or a later heartbeat continues the same prospect from file memory. Owner rules, products and agents are registry entries checked by `src/registry.js`. In the market runs the product, price and evidence came from the simulated owner's brief instead, a gap recorded in `CLAIMS.md`.

One agent would be cheaper for a single prospect. The split is here because a shared full history makes price and opt-out mistakes more likely, and the traces name which specialist acted. That benefit is a design argument: no run compared this with a single agent.

Runs persist in `data/state.json` and `data/memory/`. An outbox row is written before a send or a pilot order and marked done only after the world call returns. A restart reopens the saved door and retries only unfinished rows with the same key. Policy tiers are act, act and tell, wait, and never. Opt-out and a hidden instruction are never. A discount and a cold outreach template wait for the owner, and so does a pilot order when an owner rule asks for approval.

## Decisions and what they cost

| Decision | Why the business needs it | What it gives up |
|---|---|---|
| Fixed rules, no model | Prices, opt-outs and approvals must come out the same every time, at no model cost | Wording outside the patterns can be misread |
| One memory file per person | One customer's terms must not reach another | Facts about a whole company have to be looked up through the CRM |
| Save before acting, with a fixed key | A restart must not lose an order or place it twice | A write to disk before every action |
| Owner decides exceptions only | Waiting on standard orders loses sales | A misread rule could let an order through, so rules are re-read each time |
| Re-read the brief before acting | The owner can change the price mid-week | Many more world calls: 390 in the 94 run |

## What the evidence proved wrong

The first design sent every pilot and every reply to the owner for approval, because that looked safest. In the first final no prospect got a reply and no pilot was ordered, and the score was 51. The owner's own note said standard orders do not need approval. Now only exceptions wait. `FAILURES.md` has the detail.

## Where it stops holding

It handles a few companies and one owner on one machine. State is a single file, so two copies must not run at once. It reads messages by pattern, so a market that writes differently will need new patterns or a model for reading, with the same fixed rules still deciding what is allowed.
