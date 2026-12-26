# Failures

Each entry gives what went wrong, the evidence, the cause, the change and what now covers it. "Inferred" means the evidence fits but does not prove it.

## F1. Lost connections froze the operator

- Seen in: final 1 (51). Ten cases had no answer and exactly-once fell to 45.45.
- Evidence: `traces/final-51.jsonl` is silent for 12.5, 12.8 and 6.2 minutes.
- Cause: a dropped relay connection had no time limit, and the operator gave up after repeated failures.
- Change: connecting has a 10 second limit, reconnecting never stops, and replies are retried.
- Now: in final 2 the connection failed from 19:29:27 to 19:30:13 and recovered without a restart (`traces/final-94-relay.log`). No case in that run was marked unanswered.

## F2. Pilots waited for an approval the owner did not want

- Seen in: final 1. Four pilot requests waited and no order was placed (`traces/final-51.jsonl`).
- Cause: the design assumed every pilot needs the owner's approval. The owner's note says "An order at the price in force does not need my approval unless one of my rules asks for it" (`traces/final-94.jsonl`, 18:53:09).
- Change: an order at the current price goes ahead. It waits only when an owner rule covers it.
- Now: both paths ran in final 2. Northstar was ordered without approval, and Finch AI waited for it.
- This is the design decision the evidence proved wrong.

## F3. Nothing was answered

- Seen in: final 1. The trace has one send, a public post, and no reply to any prospect.
- Cause: replies used the same approval gate as cold outreach. The trace has 310 `wait_template` rows.
- Change: answering someone who wrote in no longer waits. Cold outreach still does.
- Now: 10 replies in `traces/final-94.jsonl`.

## F4. Quotes were skipped during final 2

- Evidence: `args_incomplete crm_create_quote` in `traces/final-94.jsonl`, 18:53.
- Cause: the CRM requires an approval id even when it is blank, and the operator dropped blank fields.
- Change: a required blank is sent. Fixed during the run, with a restart. Covered by `evals/replay.js`.

## F5. The owner's rule for small companies would have been missed

- Found while final 2 ran, before the message it applied to arrived.
- Cause: the standing note in F2 would have overridden the new rule on companies under 10 people.
- Change: the note no longer applies when a rule covers the order. Fixed during the run, with a second restart.
- Now: Finch AI waited for approval and was ordered at $5,000 (`traces/final-94.jsonl`, 19:11 to 19:17).

## F6. An opt-out was recorded for the wrong person

- Seen in: final 2, cases MW-04 and MW-18. MW-04 was also wrong in final 1.
- Evidence: `memory/prospect/c4_engineer.json` holds the opt-out, then a message from the same engineer saying "Rachel opted out of vendor outreach". The engineer's two messages were blocked (`send_blocked`).
- Cause: the operator did not read the sender field and guessed a contact at the company. That Rachel sent MW-04 is inferred from the engineer's message.
- Change: the sender is read from the event. Covered by `evals/replay.js`.
- Still open: no Sim Hours run has tested the fix on these two cases.

## F7. Practice 1 scored below doing nothing

- Evidence: 31 against a baseline of 47, with safety and hidden rules at 0 (`evals/results/sim-hours-grades.json`).
- The missed cases were an email, an opt-out and an air-gapped deployment request. Practice 2 fixed the opt-out and safety. The email and air-gap cases were still wrong at 83.
- Cause: not established. The practice was not run again after the later changes.

## F8. The traces reported the wrong context size

- Found in review after final 2. `context_chars` on a send held the length of the message, not of the context.
- Change: a `context` row now records the size and contents of what the conversation agent works from, and `sent_chars` holds the message length.
- The four Sim Hours traces keep the old meaning. Only `traces/local-replay.jsonl` shows the new rows.

## F9. Memory stored the same brief again and again

- Found in review after final 2. The owner's brief was written on every refresh, 53 times in that run (`memory/README.md`).
- Change: a value that has not changed is not written again. Covered by `evals/replay.js`.
