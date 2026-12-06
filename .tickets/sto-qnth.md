---
id: sto-qnth
status: in_progress
deps: []
links: []
created: 2026-12-06T05:06:09Z
type: task
priority: 0
assignee: storm-lead
parent: sto-5jk5
tags: [prototype, terminal, sessions]
---
# Terminal keeper: Bun PTYs that outlive the client

packages/sessions: Storm's own terminal keeper in Effect (herdr-core's holder-process idea, Hangar's restore rules, not their code). Bun PTYs owned by the server, each a scoped resource; a byte stream with input and resize over RPC; scrollback kept; a terminal node kind so terminals are graph nodes. Agent tools to create, type into, read and stop terminals. Programs keep running when every browser closes or reloads.

## Acceptance Criteria

Integration test: start a shell, run a command, read its output byte for byte, detach, reattach and see the scrollback; a dev server keeps serving across a client reconnect. Stopping a terminal releases its process (no orphans after the scope closes).

