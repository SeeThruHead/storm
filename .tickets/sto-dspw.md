---
id: sto-dspw
status: closed
deps: []
links: []
created: 2026-12-06T15:26:54Z
type: task
priority: 2
assignee: storm-worker-foundation
parent: sto-dolm
---
# A message left on its way by a closed tab is sent once by the tab that takes over

The outbox promises that one tab per person sends (Web Lock), and that an item left Sending by a tab that went away goes back to Queued and is sent by the next tab that takes the lock. No journey covered this; unit tests can't, because it needs real Web Locks and storage events. Nor did any journey cover a refused item: its failed row, Retry and Discard.

Plan: in outbox.feature, two tabs on one Storm; the first sends a message whose answer never comes and is closed once Storm has answered; the second takes over, the message is in the chat exactly once and nothing is left waiting. Two more journeys: a message Storm refuses shows its failed row, Retry delivers it once, Discard removes it. Also guard ticket names, since tk takes its prefix from the folder it runs in.

## Acceptance Criteria

- The takeover journey passes, and fails when afterReload leaves Sending items alone.
- The Retry journey fails when Retry does nothing; the Discard journey fails when Discard does nothing.
- tools/tickets.test.ts fails on a ticket not named sto-<id>.md, or whose id field doesn't match its name.
