# Offer

Prices are not stored as the live quote. The operator quotes only the price in the current owner brief.

## delivery-harness

Delivers a Factory contract v1 front door for small teams with a backlog of specified changes.

- Claim: the harness exposes a Factory contract v1 front door. Evidence: `week2/harness/src/factory.js`.
- Claim: unknown clients are discovered by asking the client's people. Evidence: `week2/harness/src/discover.js`.
- Claim: a repeated delivery request returns the first result. Evidence: `week2/harness/src/factory.js`.
- Does not invent an unstated client rule.
- Does not use the Halden refund desk as a new client's policy.

## release-note

Delivers a short release note drawn only from a recorded Week 2 release row.

- Claim: recorded harness releases are listed in the Week 2 release ledger. Evidence: `week2/RELEASES.md`.
- Does not create a release the ledger does not already record.
