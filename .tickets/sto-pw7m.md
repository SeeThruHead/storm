---
id: sto-pw7m
status: closed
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


## Notes

**2026-12-06T05:42:14Z**

Part 1 (fact log, projections, cursors) is PR #9. Part 2 dropped per storm-lead: each graph node is an Effect Cluster entity, so its persisted mailbox is the inbox, and the queue node is an entity whose items come from the fact log (enqueued and taken as facts, the queue a projection), with claim-once from the entity handling one message at a time. Extract a generic work queue if a second user appears. Later: page catchUp once logs grow.
