---
id: sto-y9qy
status: open
deps: []
links: []
created: 2026-12-10T18:23:22Z
type: bug
priority: 2
assignee: Shane Keulen
---
# Local and CI e2e runs collide on /tmp/storm-e2e-shared-<port>

playwright.config.ts clears /tmp/storm-e2e-shared-<port> before starting the shared server. A local run as sth leaves that folder behind (secrets, terminals at mode 700); when CI's free port matches, the CI user cannot remove it and the web server fails to start (PR 122's first CI run). Name the folder per run (port plus a random suffix, or under the runner's own temp) and clean it up at teardown.

