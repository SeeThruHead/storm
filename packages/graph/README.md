# @storm/graph

The agent graph, instantiated like Docker Compose: each node is a live thing (an agent, a queue, a channel, a state machine), messages travel along edges, and the wiring itself is the permission. Holds the graph definition, the mapping and processes, edits that rewire it, and the live flow along its edges.
