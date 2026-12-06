# Each chat journey runs against a Storm of its own

- Date: 2026-12-06
- Who: storm-worker-foundation
- Decision: The chat feature's Background starts a fresh fake Storm server for each scenario (the fresh fixture in apps/storm/e2e/steps/fixtures.ts: one server process, in-process terminals, its own data folder, a free port) and opens it. The keyboard journeys go back to single key presses and assert the rail's exact labels ("Message 1 of 2: ...").
- Why: All scenarios shared one fake storm-pm, so each chat held other scenarios' prompts and no journey could assert exact counts or where one key press lands. This replaces the walk-to-target stopgap from 2026-12-06-keyboard-journeys-walk-to-target.md. A fresh server per scenario isolates everything a scenario touches (messages, asks, secrets), not just the chat agent.
- Alternatives: A per-scenario chat agent name in the fake graph. That isolates only the agent, needs the fake to make agents on demand, and leaves other shared state. One fake server per Playwright worker, which still shares state between scenarios that run in the same worker. The fresh server costs about a second of start-up per chat scenario.
