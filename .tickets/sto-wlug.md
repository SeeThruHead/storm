---
id: sto-wlug
status: closed
deps: []
links: []
created: 2026-12-10T10:59:12Z
type: task
priority: 1
assignee: storm-lead
parent: sto-8mbc
tags: [architecture]
---
# Cluster message storage writes every envelope to the fact log

A MessageStorage Layer for effect/cluster that records each saved request, envelope and reply as a fact before delegating to SqlMessageStorage, so delivery stays durable and the log holds every message.

## Acceptance Criteria

Property tests: across generated sends and restarts, every message saved is delivered exactly once and has its fact; the runtime runs on the new Layer.

