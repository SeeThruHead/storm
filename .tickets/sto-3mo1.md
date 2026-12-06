---
id: sto-3mo1
status: in_progress
deps: []
links: []
created: 2026-12-06T15:23:38Z
type: bug
priority: 2
assignee: storm-worker-foundation
parent: sto-dolm
---
# The hooks install packages before they typecheck, so the first commit after a pull passes

After a git pull that adds packages, the first pre-commit fails moon run :typecheck with TS2307 for modules that exist (@effect/sql-sqlite-bun, @anthropic-ai/claude-agent-sdk, @storm/sessions/...), and moon stops the other typecheck tasks with SIGTERM. Cause: the pull changes bun.lock but nothing links the new packages until bun install runs. bun install then prints 'no changes' (the lockfile matched) while still linking them, which made it look like a flaky retry.

## Acceptance Criteria

Reproduced red: a clone installed at an older commit, then moved to a newer one without bun install, fails the pre-commit with TS2307. Green: with the fix the same steps commit cleanly.

