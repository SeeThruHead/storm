---
id: sto-wgqa
status: open
deps: [sto-pfws]
links: []
created: 2026-12-10T10:59:12Z
type: task
priority: 1
assignee: storm-lead
parent: sto-8mbc
tags: [architecture]
---
# The example team is Effect code and replaces graph.json

PM, lead, three workers as Cluster entities, and a heavy DurableQueue with 3 runners whose result returns to the sender as a message. graph.json and the JSON graph loading go away.

## Acceptance Criteria

A journey: a worker's heavy job runs on a runner and its result wakes the worker; no graph.json read at startup.

