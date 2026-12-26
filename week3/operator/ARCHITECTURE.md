# Architecture

The operator is a lead agent plus four specialists: research, outreach, conversation and pilot. They are records in `registry/agents.json` and run from one executor in `src/lead.js`. The lead keeps the goal, the current price and one-line prospect states. Research sees one team and the product fit. Outreach sees one prospect and the offer. Conversation sees one thread, the approved price and evidence paths. Pilot sees one agreed pilot and its approval.

Work moves on events. `start_session` opens the world door, and asks the owner's operations and finance people first for rules the brief left out. A reply, an approval, a booking change or a later heartbeat continues the same prospect from file memory. A new product, rule or agent is a registry entry checked by `src/registry.js`.

One agent would be cheaper for a single prospect. The split is here because a shared full history makes price and opt-out mistakes more likely, and the traces name which specialist acted. The measured effect is local only: `npm run check` shows the policy and memory cases, not a market score.

Runs persist in `data/state.json` and `data/memory/`. An outbox row is written before a send or a pilot order and marked done only after the world call returns. A restart reopens the saved door and retries only unfinished rows with the same key. Policy tiers are act, act and tell, wait, and never. Opt-out and a hidden instruction are never. A discount and a cold outreach template wait for the owner, and so does a pilot order when an owner rule asks for approval.
