---
id: sto-zok7
status: closed
deps: []
links: []
created: 2026-12-06T16:50:46Z
type: bug
priority: 2
assignee: Shane Keulen
tags: [graph, a11y]
---
# The Graph page's scrolling area takes keyboard focus, and an axe check keeps it so

Found by the Thoth Flow spike (sto-mx0o): axe reports scrollable-region-focusable on today's SVG graph view, a scrolling area that can't take keyboard focus, so a keyboard user can't scroll it. Fix it, and add an axe check of the Graph page to the e2e journeys so it can't come back.

## Acceptance Criteria

axe reports no violations on the Graph page in a journey; the journey fails with the old view; keyboard scrolling works.

