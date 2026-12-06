---
id: sto-25q7
status: open
deps: []
links: []
created: 2026-12-06T12:28:32Z
type: task
priority: 2
assignee: Shane Keulen
parent: sto-dolm
---
# Chat de-duplicates by message id

The chat de-duplicates messages by sender plus text, so two identical messages from one sender collapse into one. Use the message id.

## Acceptance Criteria

A journey sends the same text twice from one sender and sees two messages; a replayed delivery of one id still shows once.

