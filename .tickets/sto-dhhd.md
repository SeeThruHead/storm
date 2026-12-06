---
id: sto-dhhd
status: closed
deps: []
links: []
created: 2026-12-06T12:28:32Z
type: task
priority: 2
assignee: Shane Keulen
parent: sto-dolm
---
# The Timeline's event kinds come from the graph's taxonomy

Today the Timeline knows eight kinds fixed in Storm's code. The graph's event taxonomy (sto-6p5f) is the source: kinds, their labels and filters are read from it, so a graph adding a kind gets it on the Timeline without a Storm change.

## Acceptance Criteria

A journey runs a graph with a kind Storm's code has never named; it shows on the Timeline and filters by it; no list of kinds remains in the Timeline code.

