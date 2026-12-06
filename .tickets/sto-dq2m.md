---
id: sto-dq2m
status: closed
deps: []
links: []
created: 2026-12-06T04:42:53Z
type: epic
priority: 0
assignee: storm-lead
tags: [client, spar, milestone]
---
# First working Storm client in Spar against a fake backend

Shane, 5 Dec: 'I want it looking like what this mock has, but obviously configurable. I want people to customise it basically the same way you can with Herdr. My thing is like Herdr, but the backend architecture is customisable.' apps/storm web client in Spar with @storm/design-system, the screens from docs/mockup-4.html; a fake backend behind the real service interfaces (Effect layers, RPC contracts from docs/design.html) so the real one later is a layer swap; the UI assembled from data (layout and views as config, like Herdr's) with the config format recorded as an open question with options; end-to-end tests of the core journeys in CI from day one.

## Acceptance Criteria

Opens in a browser from apps/storm; slices sidebar, team cards, PM chat with rich blocks, Ctrl+A hints, splits with an xterm terminal, inbox, timeline, settings and graph editor all work against the fake backend; swapping the fake backend is a layer change only; core journeys covered by e2e tests that run in Gitea CI and gate merges; design page lists the open UI-config question with options.

