---
id: sto-25q7
status: closed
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


## Notes

**2026-12-06T12:41:26Z**

The original case did not reproduce: live messages are held by id, so two identical sends show twice and a replayed delivery shows once (journey and unit test prove both). What changed instead, per storm-lead: tell calls carry the id of the message they sent, so the chat pairs an agent's replies with its transcript by id; Shane's letters keep pairing by sender and text. The fake now records agents' replies, which the reload half of the journey needed.
