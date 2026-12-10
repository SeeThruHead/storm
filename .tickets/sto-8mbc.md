---
id: sto-8mbc
status: open
deps: []
links: []
created: 2026-12-10T10:59:12Z
type: epic
priority: 1
assignee: storm-lead
tags: [architecture]
---
# Agent systems as plain Effect: three primitives and a runtime that draws them

Shane approved 10 Dec (docs/decisions/2026-12-10-agent-systems-are-plain-effect.md). Agent systems are plain Effect code; Storm adds Agent, Human and Terminal, plus Layers that record every message to the fact log; the graph view is derived from the program and the log. graph.json goes away. Each step lands as a PR with CI green and its e2e journey.

