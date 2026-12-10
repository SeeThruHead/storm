---
id: sto-duox
status: open
deps: []
links: []
created: 2026-12-10T18:42:23Z
type: bug
priority: 2
assignee: Shane Keulen
---
# AgentKind progress test times out under load

apps/storm/src/server/AgentKind.test.ts 'what an agent writes to its transcript counts as progress, so its leases are renewed' timed out after 5s twice in a row on a fresh worktree (once inside heavy check:affected, once alone), then passed on the next run. The until() poll on the progress Ref has a fixed 5s budget; find what it waits on and make the wait event-driven rather than timed.

