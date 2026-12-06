---
id: sto-mx0o
status: closed
deps: []
links: []
created: 2026-12-06T16:24:05Z
type: task
priority: 2
assignee: storm-lead
tags: [graph, spike]
---
# Spike: Thoth Flow for the graph view and editor

Shane, 6 Dec, via chief-of-staff: 'check this out for diagram creation'. Thoth Flow (github.com/AHS12/thoth-flow, MIT, npm thoth-flow): WebGL2 node and diagram canvas, React Flow-shaped API, Canvas 2D fallback, about 30 KB, bindings for React, Vue, Svelte, a web component and plain JS. Claims 5,000 nodes and 7,000 edges smoothly. No auto-layout. A candidate, not a decision. Weigh it against what the live graph view and editor use today, from Spar (web component or mount): rendering Shane's graph with messages moving along edges, edit gestures, theming with Storm's tokens, accessibility (a canvas has no DOM for screen readers or e2e roles), and what layout it would need (e.g. elk or dagre).

## Acceptance Criteria

A short write-up in docs/ with a working branch that renders Storm's real graph in Thoth Flow inside the Spar client, frame timings at Shane's graph size and at 5,000 nodes, and a plain recommendation with the trade-offs, including how e2e journeys would find nodes on a canvas.

