---
id: sto-av9c
status: closed
deps: [sto-uswc]
links: []
created: 2026-12-06T05:31:49Z
type: feature
priority: 2
assignee: storm-lead
parent: sto-5jk5
tags: [terminals]
---
# Restore rules: bring agents and programs back after a reboot

From Hangar: a record of what should be running (command, folder, environment, the agent's session id) and a rule per program (claude --resume <id>, codex resume <id>, a shell in the same folder), with a reconcile loop that restores anything missing. Covers what the holder can't: the holder itself dying or the machine rebooting.

## Acceptance Criteria

After a machine reboot, Storm restores every terminal and agent session by its rule; nothing typed is lost.

