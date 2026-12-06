---
id: sto-zl6n
status: closed
deps: []
links: []
created: 2026-12-06T14:12:01Z
type: task
priority: 1
assignee: Shane Keulen
parent: sto-dolm
---
# End-to-end journeys on the real backend, with a recorded Claude stand-in at the edge

Found in #94: every journey runs on the fake backend, because the real backend's agents act only through Claude sessions and the journeys run no harness. So the real composition (graph runtime on SQLite, fact log, terminal keeper, the real Claude adapter) is never exercised end to end. Add a Claude stand-in at the harness edge: a stub claude binary (STORM_CLAUDE_PATH) that replays scripted sessions (tool calls such as tell_storm_window and recording events, with its transcript written as Claude writes it). Then run a set of core journeys on STORM_BACKEND=real against it: a message to an agent and its reply, an agent recording a declared event kind that shows on the Timeline, a terminal surviving a server restart.

## Acceptance Criteria

A journey set runs in CI on the real backend with the stand-in, and fails when the real adapter, fact log or runtime breaks (shown red on a deliberately broken build); the stand-in's scripts are checked against a recorded real Claude transcript format so they cannot drift silently.

