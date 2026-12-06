---
id: sto-bqyh
status: closed
deps: []
links: []
created: 2026-12-06T08:43:57Z
type: feature
priority: 2
assignee: Shane Keulen
parent: sto-av9c
---
# A restored shell comes back in the folder it was last in

Restore uses the folder a terminal started in, so a shell that cd'd elsewhere comes back in the wrong place. The holder samples /proc/<pid>/cwd of each running terminal every 10 seconds, writes it into the terminal's record only when it changed, and the restore starts the program there.

## Acceptance Criteria

A shell that cd's into a new folder, after one sample and a kill of the keeper, is restored in that folder (keeper test). The record is written only when the folder changed. On a system without /proc the sample is skipped.

