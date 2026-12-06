---
id: sto-hv93
status: closed
deps: []
links: []
created: 2026-12-06T12:28:32Z
type: task
priority: 2
assignee: Shane Keulen
parent: sto-dolm
---
# Fact-log catch-up reads in pages

A reader catching up reads the whole fact log at once. Catch-up reads in bounded pages from its last position, so memory stays flat as the log grows.

## Acceptance Criteria

A test catches up over a log much larger than one page with bounded memory per page and the same result as reading it all; resuming from a saved position skips nothing and repeats nothing.

