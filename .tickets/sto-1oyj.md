---
id: sto-1oyj
status: closed
deps: []
links: []
created: 2026-12-06T13:33:43Z
type: task
priority: 1
assignee: Shane Keulen
parent: sto-dolm
---
# The server accepts each user action's key once

From foundation's list (2026-12-06): SendFromWindow, StartTerminal, AnswerQuestion, StoreSecret and WriteTerminal are not safe to repeat, so a retry after a lost answer does the action twice (resend already has this gap). Each takes an optional idempotency key (a UUIDv7 made in the browser); the server records it with the result and answers a repeat with the first result, doing nothing again. Optional field, so old clients keep working. MarkEvent is done in #87.

## Acceptance Criteria

For each action, a test sends the same key twice (and once after a lost answer) and finds one effect and the first result returned; a property test over interleaved repeats shows no action done twice.

