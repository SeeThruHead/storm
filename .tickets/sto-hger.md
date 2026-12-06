---
id: sto-hger
status: closed
deps: []
links: []
created: 2026-12-06T12:28:32Z
type: task
priority: 2
assignee: Shane Keulen
parent: sto-dolm
---
# A failed fact write is never only logged

The audit trail must not silently miss an event. Where a fact write fails today it is logged and the work carries on. A failed write either fails the action that caused it (typed error to the caller) or is retried durably until it lands; never dropped.

## Acceptance Criteria

A test with a fact log that fails writes shows the caller gets a typed error or the fact lands after recovery; a property test shows no accepted action is missing from the log.

