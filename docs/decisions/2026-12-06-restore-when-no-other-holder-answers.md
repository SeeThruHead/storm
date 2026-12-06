# A holder restores only when no other holder answers, and before it serves

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** A holder that starts while no other holder answers on the holder folder (a reboot, or a crash restarted by systemd) restores every terminal still recorded as running, and does so before it opens its socket. A holder that starts beside a live one (an upgrade) restores nothing. A restored terminal keeps its id and node, so its pane reattaches, and shows its earlier screen first.
- **Why:** During an upgrade the old holder still runs those terminals, so restoring them would run each program twice. Restoring before serving means the server never lists a half-restored set; the reboot journey failed with an empty pane list until the order changed.
- **Alternatives:** Restore in the server (the server does not own terminals and restarts more often); restore after serving (the server can list before the restore ends); new ids for restored terminals (panes would not find them).
