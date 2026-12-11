---
id: sto-u7vy
status: closed
deps: []
links: []
created: 2026-12-11T10:54:40Z
type: task
priority: 1
assignee: Shane Keulen
---
# Graph structure on Effect's Graph module

Shane: switch Storm's graph structure to Effect's Graph module (effect 4.2.0). The definition (graph.json / Definition.ts) decodes into an Effect Graph of nodes and edges. Validation through Graph's algorithms: edges, owners and containers that name a missing node; containment cycles (findCycle); nodes nothing can reach (bfs from every window a person owns and every schedule). Traversal through its walkers: routes (outgoing and two-way incoming edges), a node's containers (dfs), a slice's members. Export through Graph.toMermaid as a new GraphMermaid query. The Graph service keeps its name and public RPCs; the protocol only grows. Done when: the shipped graph and every fixture pass; a graph.json with a missing end or a containment cycle is refused at startup with a message naming it; an edit that would leave one is refused; check and e2e green; deployed; before/after posted.

