---
id: sto-pw7m
status: open
deps: []
links: []
created: 2026-12-06T05:06:09Z
type: task
priority: 0
assignee: storm-lead
parent: sto-5jk5
tags: [prototype, primitives]
---
# Fact log and durable primitives on SQLite

packages/primitives: the fact table on effect/sql (SQLite on STHDEV), appended in one transaction with projections, ids unique, a cursor per reader; the inbox and work-queue primitives the graph's nodes are built on. The Timeline and the live graph view read from it.

## Acceptance Criteria

Property tests: appending then replaying gives the same projection; a repeated fact id is ignored; a reader resumes from its cursor after restart. Survives a server restart with no facts lost.

