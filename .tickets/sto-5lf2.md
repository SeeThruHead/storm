---
id: sto-5lf2
status: closed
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


## Notes

**2026-12-06T12:56:45Z**

Per storm-lead: samples pooled across every Storm of the run (new PerformanceSamples action), minimum 20 samples per timing, judged in the e2e global teardown by tools/timing-budgets.ts. Per-Storm judging judged nothing (6 samples at most). The performance journey opts out with @timings-not-judged; frames are judged in its steps.
