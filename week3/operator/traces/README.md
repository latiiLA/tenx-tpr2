# Traces

One row per action: time, trigger, agent, action, reason, policy tier, model and cost.

- `practice-31.jsonl`, `practice-83.jsonl`, `final-51.jsonl`, `final-94.jsonl`: the operator's own trace of each Sim Hours run, split by time and otherwise unedited.
- `final-94-relay.log`: the connection log of the last run, with both restarts and the dropped connection.
- `local-replay.jsonl`: a local test against a scripted world, not a market run.

In the Sim Hours traces, `context_chars` on a send is the length of the message (F8 in `FAILURES.md`). All messages went to simulated channels.

## Reading a restart

In `final-94.jsonl` the CRM is down from 18:53:12 and Northstar's order fails. The operator is stopped and started again (`relay connected` in the log), reads its saved state and keeps retrying the same order. It goes through once, at 18:56:32. Sim Hours scored exactly-once at 100 for that run.
