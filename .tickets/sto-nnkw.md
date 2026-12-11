---
id: sto-nnkw
status: closed
deps: []
links: []
created: 2026-12-11T15:35:00Z
type: bug
priority: 0
assignee: Shane Keulen
---
# e2e Storms remove their temp folders when they stop

Every e2e Storm (storm-fresh-*, storm-own-*, the @real journeys' home and work folders), the shared Storm (storm-e2e-shared-<port>) and the evidence unit test left their folders in /tmp. On STHDEV about 16k of them used up /tmp's inodes and every shell command on the machine failed.

