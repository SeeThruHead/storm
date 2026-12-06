---
id: sto-qjtv
status: closed
deps: []
links: []
created: 2026-12-06T12:28:32Z
type: task
priority: 2
assignee: Shane Keulen
parent: sto-dolm
---
# A parked message's try count survives a restart

The count of delivery tries for a parked message lives in memory, so a restart resets it and a poison message is retried forever. Keep it with the message, durably.

## Acceptance Criteria

A test parks a message, restarts the runtime, and the count carries on from where it was; the give-up rule fires at the same count across restarts.

