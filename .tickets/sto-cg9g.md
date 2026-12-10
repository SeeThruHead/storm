---
id: sto-cg9g
status: open
deps: [sto-wgqa]
links: []
created: 2026-12-10T10:59:12Z
type: task
priority: 1
assignee: storm-lead
parent: sto-8mbc
tags: [architecture]
---
# The Graph page is derived from the program and the log, with live pulses

Actors, what each accepts and who sent to whom come from the running program and the fact log; pulses for written, delivered, opened, queued, done; a reload shows what is in flight.

## Acceptance Criteria

A journey: a message pulses along its edge through each state; after a reload, in-flight work still shows.

