---
id: sto-5oy1
status: closed
deps: []
links: []
created: 2026-12-06T12:28:32Z
type: task
priority: 2
assignee: Shane Keulen
parent: sto-dolm
---
# A held queue item can be released

A queue item held by a worker that died or let go stays held. Releasing it (by its holder, or when its holder is gone) puts it back for the next taker, exactly once.

## Acceptance Criteria

Tests: a release by the holder, a release when the holder is removed or by the graph's owner, and a property test that an item is never taken twice nor lost across holds and releases.

