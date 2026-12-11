---
id: sto-4ahq
status: open
deps: []
links: []
created: 2026-12-11T00:11:17Z
type: bug
priority: 1
assignee: storm-lead
parent: sto-5jk5
tags: [comms, graph, runtime]
---
# Messages and asks carry an idempotency key; redelivery is deduped

Shane, 10 Dec: "Shouldn't we have an idempotency key on things like that?" Seen: after a session restart, a message from the window was redelivered with "may already have acted on it", and an ask cut off by the restart left its outcome unknown, so the agent had to guess and could ask twice.

Wanted: every message gets a key from its sender, and the receiving node records the keys it has handled. A redelivered message with a key that was already handled never reaches the agent again. A retried ask reuses its key, so Shane sees at most one question card and the retry gets the answer he already gave. Delivery stays at-least-once; handling becomes exactly-once.

## Acceptance Criteria

Gherkin: restart an agent's session mid-turn and see the window message reach it once; interrupt an ask, retry it, and see one question card whose answer goes back to the retry.
