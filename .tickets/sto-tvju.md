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


## The look (Shane, 10 Dec, via PM)
Node-RED style: boxes with ports, and positions you drag and save. Positions belong to the graph's layout data (round-trip through JSON with the graph), not to the browser. Until a node has a saved position it gets a tidy default: one frame per slice, read left to right (window, PM, lead, workers), with channels and queues between the frames. Nodes reuse the team-card avatar and name plus a status dot (up, asleep, down). Queue nodes show a short list and a count; state machines show the current state. Edges are thin lines with plain-word labels ("talks to", "spawns"). Hidden edges stay off unless "show hidden" is on; then they show dashed and faint. Each message moves once along its edge as a dot, with no blinking; reduced motion shows a count per edge. Graphite tokens, dark by default; on a phone the slice frames stack. Dragging is the only editing in this ticket: it saves the position and nothing else (wiring stays in sto-pou6).
