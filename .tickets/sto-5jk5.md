---
id: sto-5jk5
status: open
deps: []
links: []
created: 2026-12-06T05:04:57Z
type: epic
priority: 0
assignee: storm-lead
tags: [milestone, dogfood]
---
# Storm hosts its own team: first real prototype

Shane, 6 Dec: 'Build me the simple prototype that matches how I work today. Use the client, the server, real terminals. Look very much like the latest mockup. Use the graph we set up; one graph for all slices is fine. I want to see how performant it is, how fast it renders, messages flowing through the system, the audit log. I want to use it, and ideally use it to build itself.'

In scope:
1. One Storm server on STHDEV (single machine; one Effect Cluster, SQLite), the Spar client served by it.
2. The graph runtime with Shane's preset applied to every slice: his window node -> PM -> lead -> workers, the team room as a channel node, a work queue node. Nodes are durable Effect Cluster entities; messages only travel edges.
3. Real agent sessions run through their API (Claude Agent SDK first), rendered as rich chat (tool cards, diffs, todos, images, questions, secret prompts, the message rail). One session per agent; Shane's turns shown, agent-to-agent turns folded (node and edge settings, defaults per the brief).
4. Real terminals: Storm's terminal keeper (Bun PTYs; programs survive a client restart). Shane opens shells with Ctrl+A %; agents create, type into, read and stop terminals, hidden by default, shown on their cards.
5. The live graph view: messages moving along edges, items landing in the queue.
6. The Timeline: the fact log as the audit trail, filterable by everything, slice and agent.
7. Looks like docs/mockup-4.html (latest pass): slices sidebar, team cards, left-to-right rule, Ctrl+A popup, Herdr colours, Orca scrollbar.
8. Performance visible: render and message-latency numbers on screen (a small toggle), measured, with a budget.
9. The Storm team itself (PM, lead, workers) runs inside it.

Out for now: ticket boards, docs, inbox, multi-machine and work/home, mods, other harnesses beyond Claude.

The fake backend from sto-dq2m stays as the test layer; this epic swaps in real layers behind the same contracts.

## Acceptance Criteria

Shane opens Storm in his browser from STHDEV and: sees his slices and team; chats with storm-pm as rich chat; watches a message he sends travel window -> PM -> lead in the live graph view; opens a shell with Ctrl+A % and runs a dev server that survives a browser reload; sees an agent-created terminal on its card; reads the Timeline of what happened; sees render and latency numbers. The PM, lead and at least one worker run as real Claude sessions inside Storm and complete a real Storm ticket end to end. Core journeys are e2e-tested in CI.

