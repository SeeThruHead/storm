---
id: sto-5ka4
status: closed
deps: []
links: []
created: 2026-12-06T13:33:43Z
type: task
priority: 1
assignee: Shane Keulen
parent: sto-dolm
---
# Every user action is kept until the server confirms it

From foundation's list: theme, performance mode and settings, pane split and close, Inbox read, done, reopen and snooze, answering a question, storing a secret, and a key binding's command all drop a failure into a console warning, so Shane's action is lost or silently undone. Make one client outbox, the model send already half follows: an action is saved in the browser first (survives a reload), shown as pending, retried on a schedule with its idempotency key until the server confirms, and shown failed with a retry button if it gives up. Never applied on screen as done before it is confirmed, unless shown as pending. A secret's typed value is never kept in the browser's storage: a failed StoreSecret keeps the field filled and says so.

## Acceptance Criteria

A journey per group makes the first call fail (and one reloads while pending) and the action still lands exactly once; the pending and failed states are visible and pass the axe audit; a property test over generated actions, failures and reloads shows every action confirmed once or shown failed, none lost.

