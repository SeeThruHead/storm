---
id: sto-nlbg
status: closed
deps: [sto-fl5r]
links: []
created: 2026-12-06T05:06:09Z
type: task
priority: 1
assignee: storm-lead
parent: sto-5jk5
tags: [prototype, performance, client]
---
# Performance on screen: render and latency numbers with a budget

A small toggle shows measured numbers: frame and render time for the screen, message latency from send to delivery along each hop (from the trace spans), and flow events per second. A budget is set for each and checked in CI on the Fake composition; over budget fails the check.

## Acceptance Criteria

The numbers come from real measurements (spans, performance marks), not estimates; a test proves an injected delay shows up in the latency figure; CI fails when a budget is exceeded.

