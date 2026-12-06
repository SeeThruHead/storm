---
id: sto-5lf2
status: open
deps: []
links: []
created: 2026-12-06T12:28:32Z
type: task
priority: 2
assignee: Shane Keulen
parent: sto-dolm
---
# CI checks real timings against the performance budgets

The performance budgets (Figures.budgets) are shown on screen but nothing fails when a change breaks them. CI measures the budgeted timings in the journeys and fails when one is over.

## Acceptance Criteria

A CI step reports each budgeted timing against its budget and fails the run when one is over; shown red on a deliberately slowed build.

