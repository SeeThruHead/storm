---
id: sto-pou6
status: closed
deps: [sto-fl5r]
links: []
created: 2026-12-06T04:44:28Z
type: task
priority: 2
assignee: storm-lead
parent: sto-dq2m
tags: [client, pages]
---
# Settings and the Graph editor

Graph editor as a footer page: nodes, slices, plain-word edges, each slice's process; select a node to edit its properties; add a node or edge by keyboard; changes go through Topology and the screen re-derives. Settings: mapping, processes per slice, widgets, theme, viewpoint, adapters and their state.

## Acceptance Criteria

Gherkin journeys: add an agent to a slice in the graph editor and see its card appear; change a mapping rule in Settings and see the sidebar change.


## The graph editor is the live view (Shane, via PM)
The graph is where data flows, not a gate (design page, section 6). So the editor is also the live view of the running system: it subscribes to the Graph `flow` stream and draws what moves as it happens: a message travelling along an edge, an item landing in or taken from a queue node, a state machine changing state, a node coming up, sleeping or going down. Filtered by each edge's `shown`. No blinking: movement is a single pass along the edge, counts change in place. Editing a wire goes through `apply(edit)` and the next traffic visibly takes the new path. Reduced-motion setting replaces movement with a count per edge. Gherkin journeys: watch a message travel from the lead to a worker; connect a new edge and see the next message use it.

## Same look as the live view (Shane, 10 Dec, via PM)
Node-RED boxes with ports; the editor is the live view (sto-tvju) plus wiring. Drag from a port to a port to add an edge; keyboard equivalents as already planned.
