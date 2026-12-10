---
id: sto-pfws
status: closed
deps: [sto-wlug]
links: []
created: 2026-12-10T10:59:12Z
type: task
priority: 1
assignee: storm-lead
parent: sto-8mbc
tags: [architecture]
---
# Agent and Human are Effect services, and storm-pm runs on them

Agent: a harness service (start, turn, resume, tools), Claude SDK adapter first. Human: message Shane in his window and wait durably for his answer. Port storm-pm onto them.

## Acceptance Criteria

storm-pm answers through Agent; a Human question survives a restart; journeys for both.

