---
id: sto-tvju
status: in_progress
deps: [sto-fl5r, sto-okzs]
links: []
created: 2026-12-06T05:06:09Z
type: task
priority: 1
assignee: storm-lead
parent: sto-5jk5
tags: [prototype, graph, client]
---
# The live graph view

The graph as it runs, from the flow stream: nodes per slice, messages moving along edges as a single pass, items landing in the queue node, machines changing state, nodes up, asleep or down; filtered by each edge's shown; reduced motion shows counts. Built as a registered component like any other. Editing is out for the prototype (sto-pou6 keeps it).

## Acceptance Criteria

Gherkin: send the PM a message and watch it travel window -> PM, then PM -> lead when the PM passes it on; an enqueued item appears on the queue node.

