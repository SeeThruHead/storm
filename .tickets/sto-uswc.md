---
id: sto-uswc
status: closed
deps: [sto-jenh]
links: []
created: 2026-12-06T05:31:49Z
type: feature
priority: 1
assignee: storm-lead
parent: sto-5jk5
tags: [terminals]
---
# Terminal holder: terminals survive a Storm server restart or upgrade

Decided with Shane (brief, Decisions): Storm's keeper borrows herdr-core's holder trick. A small separate holder process owns every PTY and is every program's parent; the server connects to it over a local socket and streams bytes, so no PTY is ever passed between processes. Server restart: the new server reconnects and gets each terminal's recent output to rebuild screens. Upgrade: the old holder drains (keeps its terminals until they exit) while a new holder takes new ones. Not needed for the first prototype, which only requires surviving a client reload.

## Acceptance Criteria

Restarting or upgrading the Storm server leaves every terminal's program running; screens come back with recent output; an e2e test restarts the server mid-session.

