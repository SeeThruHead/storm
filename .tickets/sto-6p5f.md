---
id: sto-6p5f
status: closed
deps: []
links: []
created: 2026-12-06T08:44:30Z
type: feature
priority: 1
assignee: storm-lead
parent: sto-5jk5
tags: [timeline, graph]
---
# Decision events and the event taxonomy in the graph

Shane, 6 Dec (brief: Decisions as events): node kinds declare the events they emit; a graph adds shared and custom event kinds; agents get a tool and standing guidance to emit a 'decision' event (what, why, alternatives) that travels no edge and lands in the fact log; the Timeline's kind filters come from the graph's taxonomy, and a Decisions view lists them for Shane to scroll and mark.

## Acceptance Criteria

An agent records a decision with one tool call; it appears in the Timeline under a Decisions filter derived from the graph's taxonomy; Shane can mark a decision (e.g. 'bad') and the mark is a fact; a custom event kind declared in the graph shows as its own filter.

