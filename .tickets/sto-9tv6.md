---
id: sto-9tv6
status: closed
deps: []
links: []
created: 2026-12-06T13:33:43Z
type: task
priority: 1
assignee: Shane Keulen
parent: sto-dolm
---
# Terminal input never loses a chunk from the middle

From foundation's list: a failed WriteTerminal chunk is dropped while later chunks still go, so keystrokes vanish from the middle of what was typed. Number each pane's input chunks; the holder applies them in order exactly once and the browser resends from the first unconfirmed one, so input is never reordered, skipped or doubled.

## Acceptance Criteria

A test fails one chunk in the middle of a typed line and the shell receives the line byte for byte; a property test over generated chunk loss and repeats shows every byte delivered once and in order.

