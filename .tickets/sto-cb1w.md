---
id: sto-cb1w
status: in_progress
deps: [sto-okzs, sto-qnth, sto-lknt]
links: []
created: 2026-12-06T05:06:09Z
type: task
priority: 0
assignee: storm-lead
parent: sto-5jk5
tags: [prototype, server]
---
# Server composition: real layers for the prototype, Fake layers for tests

apps/storm/src/Server.ts composes every RPC group with either the real layers (graph runtime, keeper, Agent SDK, fact log) or the Fake layers from sto-2vvu, chosen at the composition root only. Runs on STHDEV as a user service, serving the built client; reachable from Shane's Mac through sth-seat open.

## Acceptance Criteria

The e2e suite runs against the Fake composition in CI; the real composition starts on STHDEV and survives a restart with sessions and terminals reattached.


## Scope note (storm-lead)
Terminals surviving a server restart is out of this ticket: it is sto-uswc (holder) then sto-av9c (restore), after the move-in. The restart test covers graph edits, mailboxes, queue items and the fact log. Agent nodes come up with the held behaviour (letters wait in the mailbox, never acked) until auth is set; never the quiet behaviour, which drops letters.
