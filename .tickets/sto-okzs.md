---
id: sto-okzs
status: closed
deps: [sto-pw7m, sto-2vvu]
links: []
created: 2026-12-06T05:06:09Z
type: task
priority: 0
assignee: storm-lead
parent: sto-5jk5
tags: [prototype, graph]
---
# Graph runtime on Effect Cluster: nodes as entities, outlets per edge, the flow

packages/graph (renamed from topology in sto-2vvu): Graph.up brings every node up as an Effect Cluster entity (SingleRunner, SQLite) through the node-kind registry; one outlet per edge and nothing else; apply(edit) rewires live; flow is the stream of everything moving, also appended to the fact log. Shane's preset applied to every slice: window node -> PM -> lead -> workers pool, the team room as a channel node, a work-queue node. Window nodes are invisible pipes (design page, decided 6 Dec).

## Acceptance Criteria

Property test: no message ever reaches a node without a path of edges from its sender (generated graphs, fan-out, edits mid-run). A mailbox message survives a server restart. The preset brings up all slices from the graph JSON.

