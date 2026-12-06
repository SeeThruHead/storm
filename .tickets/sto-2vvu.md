---
id: sto-2vvu
status: in_progress
deps: []
links: []
created: 2026-12-06T04:44:28Z
type: task
priority: 0
assignee: storm-lead
parent: sto-dq2m
tags: [client, backend]
---
# Service contracts and the fake backend, behind the real interfaces

Contracts for what the client needs, defined once through packages/framework Action (RPC from one definition): Topology (graph, slices, mapping, processes), Sessions (agents, status, transcript stream, terminal byte stream, history), Comms (rooms, posts, who-was-woken), Work (boards, tickets, comments, saved views), Artifacts (docs), Timeline (fact log projection), Inbox. Each context exposes its service as Context.Service plus a Fake layer holding mockup-4's fixture data with live ticking (an agent starts, a ticket moves). apps/storm serves them over Effect RPC. Swapping to a real backend later is a layer change only.

## Acceptance Criteria

Every client call goes through these contracts; each Fake layer has unit tests; a test proves the server builds with the Fake layers and answers each RPC; no client code imports a Fake.


## Correction: Graph, not Topology (Shane, via PM)
The graph is instantiated and data flows through it (design page, section 6). No authorize, Permit or Refused, and no permit argument on any context's write. Rename packages/topology to packages/graph (and its AGENTS.md row) in this PR. The Graph contract for the client: the graph value, mapping and processes, `apply(edit)` to rewire, and a live `flow` stream (message along an edge, item enqueued or taken, machine state changed, node up, asleep or down) that the Fake emits as it ticks, deterministic under TestClock.
