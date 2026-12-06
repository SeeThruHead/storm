---
id: sto-lyc1
status: closed
deps: []
links: []
created: 2026-12-06T04:44:28Z
type: task
priority: 0
assignee: storm-lead
parent: sto-dq2m
tags: [client, foundation]
---
# Spar in the workspace on Effect 4.2, the app shell, and e2e in CI gating merges

Bring Spar (~/code/spar, private, Effect 4.1.4) into Storm as workspace packages pinned to Effect 4.2.0 through the root overrides, the way spar-apps vendors it under upstream/. apps/storm gets a Vite dev server and a Bun server entry (src/main.ts) serving the built client. Playwright with playwright-bdd (Gherkin) runs one journey against the real server: the app opens and shows the slices sidebar. Gitea CI runs it on every push on the sthdev runner, and main is protected so a failing check blocks merges.

## Acceptance Criteria

bun run check passes with Spar on Effect 4.2; apps/storm opens in a browser; one Gherkin journey passes locally and in Gitea CI; branch protection on main requires the check.


## Notes

**2026-12-06T04:58:45Z**

PR storm #2 (sk/client-foundation) green in Gitea CI: check (96 tasks) and the e2e journey. Branch protection on main requires 'check / check (pull_request)'. Waiting for storm-lead to review and merge.
