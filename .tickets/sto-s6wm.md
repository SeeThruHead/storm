---
id: sto-s6wm
status: open
deps: [sto-cg9g]
links: []
created: 2026-12-10T10:59:12Z
type: task
priority: 1
assignee: storm-lead
parent: sto-8mbc
tags: [architecture]
---
# Deploy the plain-Effect Storm to STHDEV

bun run deploy; keep the storm.service.d/listen-lan.conf drop-in (STORM_HOST=0.0.0.0) behind storm.sthloc.vip.

## Acceptance Criteria

storm.sthloc.vip serves the new release; the live check passes.

