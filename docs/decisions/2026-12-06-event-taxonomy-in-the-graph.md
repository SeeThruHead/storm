# The event taxonomy lives in the graph

- **Date:** 2026-12-06
- **Who:** storm-worker-contracts (sto-6p5f)
- **Decision:** Kinds of event an agent can record are declared in the graph definition under an optional `events` map: each kind has a label, a description, `emittedBy` (node kinds or node names) and an optional `marks` list. A node kind can also bring built-in kinds: every Agent can record a `decision`. The taxonomy is the graph's own kinds, then the built-in kinds of the node kinds present, with a declared kind replacing a built-in one of the same name. `GetTaxonomy` returns it, and the client works it out from the graph it already watches using the same `taxonomyOf`.
- **Why:** The graph already decides who may talk to whom, so it is where a team says what its agents report. Declaring a kind gives the Timeline a filter for it with no client change, and one pure function computes the taxonomy for the server and the browser alike, so the two can't disagree.
- **Alternatives:** A fixed list of event kinds in code (rejected: a custom kind would need a release). A separate taxonomy file beside the graph (rejected: two files to keep in step when a node is added). The client fetching `GetTaxonomy` (kept for agents and the CLI, but the client already holds the graph, so computing it saves a round trip and a second stream).
