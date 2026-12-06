# Storm

Shane's own agentic development environment. The product is in `docs/brief.md`; the team in `docs/team.md`.

## Commands

- `bun install` installs everything and, through `prepare`, the Lefthook hooks. Run it again after pulling a change to `bun.lock`, or the pre-commit typecheck fails on missing packages.
- `bun run check` runs every project's `check` through moon (format, lint, typecheck, test, in parallel and cached). `bun run check:affected` runs only what the change touched.
- Inside a package: `bun run check`, or one step (`typecheck`, `lint`, `format`, `format:fix`, `test`, `test:related <files>`). From the root: `bun run moon run <project>:<task>`.
- `bun run e2e` runs the end-to-end journeys (`moon run storm:e2e`): builds the client, starts the real server and plays the Gherkin features in `apps/storm/e2e` in Chromium (`bun run --cwd apps/storm e2e:browsers` installs it). `bun run --cwd apps/storm dev` is the Vite dev server with Spar's devtools.
- The server picks its layers in `apps/storm/src/main.ts` only: `STORM_BACKEND=fake` (the default, used by the e2e suite) or `real` (the graph runtime on SQLite, the fact log, the terminal keeper; data in `STORM_DATA_DIR`, default `~/.local/share/storm`; graph from `STORM_GRAPH`, default `apps/storm/graph.json`). Agent nodes hold their letters until `STORM_CLAUDE_AUTH` is set, then run Claude sessions. On STHDEV it runs as the user service `apps/storm/deploy/storm.service` on port 4310, from `~/deploy/current`, a link to one release in `~/deploy/releases/<sha>`; `~/deploy/storm` is a plain clone of `main` that no agent works in, used only as the source of releases. To deploy, from any Storm checkout: `bun run deploy` (or `bun run deploy <commit>`; default `origin/main`). It clones the commit into its release folder, installs and builds the client there, smoke-starts that release on a free port with a throwaway data folder, and only when it answers starts `storm-holder@<sha>` from it, disables every other enabled `storm-holder@` instance, points `current` at it and restarts `storm`. Before building, it refuses to run while the installed `storm.service` or `storm-holder@.service` in `~/.config/systemd/user` differs from the commit's copy in `apps/storm/deploy`, and says to copy them and `systemctl --user daemon-reload`. A failure before the switch leaves the running Storm alone; a failure after it (Storm not answering on 4310) puts the previous release back. `bun run deploy --rollback` points `current` at the release deployed before and restarts `storm`. The order of releases is `~/deploy/releases.json`; the last five, the current one and any whose holder still runs are kept, the rest removed. Open it from the Mac with `sth-seat open http://localhost:4310/`.
- Terminals live in holders, separate processes (`STORM_ROLE=holder`, the user service template `apps/storm/deploy/storm-holder@.service`, one instance per deploy, named by its commit) that own every PTY. Each holder serves the terminal actions on `$STORM_DATA_DIR/holder/<generation>.sock` (folder mode 700), its generation a UUIDv7 made when it starts. The server with `STORM_TERMINALS=held` (set in `storm.service`) is a client of every holder in that folder: it lists and reaches terminals across all of them and starts new ones on the newest, and removes a socket that nothing answers on (one left by a crashed holder), so restarting the server leaves every shell and agent terminal running. With `held` it waits up to 30 seconds for a holder to answer, then refuses to start rather than keep terminals itself. A deploy starts the new commit's holder; the older holder notices a newer one answering, refuses new terminals, keeps serving its own, and exits once none is running, so shells end only when their user ends them. Only one instance stays enabled (the deploy steps disable the previous one), because enabled old instances started at boot could come up newest. Stopping or restarting a holder instance ends its shells, but each terminal keeps a record beside its scrollback in `$STORM_DATA_DIR/terminals` (`<id>.json`: what runs, in which folder, and whether it is running, exited or stopped), so a holder that starts while no other holder answers (after a reboot or a crash) brings back every terminal that was still running, under the same id and pane, its earlier screen first: a shell or other program reruns its command in the folder it was last in (the holder reads each terminal's `/proc/<pid>/cwd` every 10 seconds and records it when it changes; where there is no `/proc`, the folder it started in), `claude` resumes with `--continue` and `codex` with `resume --last` (in a folder with several, only the most recently active one resumes and the rest start fresh and say so). A restored program that exits is shown exited and never retried. The holder from before the hand-over (the plain `storm-holder.service` on `holder/holder.sock`) never exits by itself: disable it on the first deploy with instances (`systemctl --user disable storm-holder`) and stop it once its shells have ended. Installing a unit is a one-time step: copy it to `~/.config/systemd/user/` and `systemctl --user daemon-reload`. The default `STORM_TERMINALS=in-process` keeps terminals inside the server, as the e2e suite does.
- Every request says who sends it. At startup the server gives each Agent node in the graph a token, kept in that agent's own vault file `$STORM_DATA_DIR/secrets/<agent>/storm-token` (mode 600, made once and kept across restarts). A request carrying a token, as `Authorization: Bearer <token>` or the HttpOnly cookie `storm_token`, acts as that agent; a token no one holds is refused; a request with no token acts as Shane until Storm has a login (sto-290l). A message sent through a window records that sender, so the chat and the Timeline show the agent, never Shane. An agent testing the UI in Playwright reads its own file and sets the cookie before opening the page: `await context.addCookies([{ name: "storm_token", value: readFileSync(file, "utf8"), url: "http://localhost:4310/", httpOnly: true, sameSite: "Strict" }])`. No token is ever put in a page the server serves.
- `bun run stories` plays every design-system story (`moon run stories:play`) in Chromium at phone and 1440 widths, in dark and light, with an axe accessibility audit. `bun run --cwd apps/stories dev` serves the stories; `?theme=light` switches a story's theme.
- `bun run spar:refresh` replaces the vendored Spar with `~/code/spar`'s `HEAD`; see `vendor/spar/CHANGES.md`.
- Never invoke a tool binary directly; use the package scripts or moon. Heavy runs on STHDEV go through `heavy` (`heavy bun run check`, `heavy bun run e2e`).

## Tooling

- Bun workspaces with isolated installs: a package sees only the dependencies it declares. moon 2.6.4 runs and caches tasks; `versionConstraint` in `.moon/workspace.yml` and `.prototools` pin it. Bun is pinned in `.moon/toolchains.yml`, so task hashes match between the host and CI.
- Every project's `moon.yml` has an `upstream` file group (root `package.json`, `tsconfig.base.json`, the lint config and plugin, the testing package) in every task's inputs, so a change upstream reruns dependants instead of returning a cached pass. A project that starts consuming another workspace package adds it there and to its `package.json`.
- Versions are pinned exactly and kept the same everywhere: Effect and every `@effect/*` 4.2.0 (root `overrides` force one copy), TypeScript 7.0.2, `@effect/tsgo` 0.76.0, oxlint 1.96.0 (in `@effect/tsgo` 0.76.0's supported list), oxfmt 0.81.0, vitest 5.1.2, lefthook 2.3.1. Change a version everywhere at once; bump `@effect/tsgo` and oxlint together, checking the tsgo README's "Supported Package Versions".
- Typecheck is `effect-tsgo tsrs -p tsconfig.json`; lint is `effect-tsgo --tsrs-lint oxlint ...`, which loads the `effecttsgo` rules and runs type-aware rules on tsrs. Plain `oxlint` has no `effecttsgo` rules, so the lint fixture test fails with `NoReport` when the wrapper is bypassed. Every `tsconfig.json` extends the strict `tsconfig.base.json`.
- Tests are vitest through `@effect/vitest` (`it.effect`, `it.prop` with Schema arbitraries). Each `vitest.config.ts` builds from `packageSuite` in `@storm/testing`: coverage is measured when moon runs `test` (`VITEST_COVERAGE=on`), a file under 100% prints a warning (and a CI annotation) rather than failing, a package with no tests yet passes, and CI retries a failing test twice.
- Hooks: pre-commit runs oxfmt and plain oxlint on staged files, then `moon run :typecheck`; commit-msg rejects AI attribution (`tools/attribution.ts`, backed by a test that scans tracked files and history); pre-push runs `moon run :typecheck :lint :format :test`. Never `--no-verify`.
- CI: `.gitea/workflows/check.yml` on the `sthdev` runner, `bun install --frozen-lockfile`, Playwright's Chromium, then `heavy bun run check`, `heavy bun run e2e` and `heavy bun run stories`. `main` is protected: a pull request merges only when that check passes. Markdown and ticket-only commits skip it. No deploy job until the first app ships.
- Spar is vendored as workspaces under `vendor/spar/packages/*` (moon project `spar-spar`, typecheck and test only; `@spar/ui` is not vendored, Storm's design system is written on Spar itself), pinned to Effect 4.2.0. Change it only through a patch in `vendor/spar/patches`, recorded in `vendor/spar/CHANGES.md`. `vendor/` is outside oxfmt and the staged lint.

## Layout

| Folder                   | What it owns                                                                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `packages/kernel`        | branded ids (UUIDv7 via `Crypto`), `Actor`, time helpers every context needs                                                      |
| `packages/primitives`    | building blocks under the contexts: event log, work queue, topic, inbox, state machine, ask slot, timers, projections over Effect |
| `packages/framework`     | actions (one definition giving RPC, CLI and MCP), the config module, observability                                                |
| `packages/lint`          | house rules plugin, its fixtures, the base oxlint config                                                                          |
| `packages/testing`       | the shared vitest suites and the coverage bar                                                                                     |
| `packages/graph`         | the agent graph, instantiated like Compose: nodes, edges (the wiring is the permission), mapping, processes, live flow            |
| `packages/sessions`      | running agents and shells owned by a node: start, status, transcript, terminal stream                                             |
| `packages/conversation`  | the transcript-to-chat engine: harness transcripts into chat blocks (pure)                                                        |
| `packages/comms`         | messages, channels, threads, mentions, wake rules, visibility                                                                     |
| `packages/work`          | project management: tickets, comments, states, links; adapters later                                                              |
| `packages/automations`   | triggers (cron, events), targets, runs                                                                                            |
| `packages/artifacts`     | files and pages agents produce, and their viewer data                                                                             |
| `packages/timeline`      | the fact log projection, filtered by kind, slice, agent and time                                                                  |
| `packages/inbox`         | one list per person: assignments, mentions, replies, agent results; read, done, snooze                                            |
| `packages/cluster`       | nodes, membership, addresses, ownership, the work/home boundary                                                                   |
| `packages/identity`      | principals (humans, agents), secret requests, the secrets vault                                                                   |
| `packages/design-system` | Storm's own tokens and components on Spar                                                                                         |
| `packages/terminal`      | the terminal service interface (xterm.js today, Ghostty later)                                                                    |
| `apps/storm`             | the node: server entry (`src/main.ts`), the Spar client (`src/client`), its end-to-end journeys (`e2e`)                           |
| `apps/stories`           | a story for every design-system component and state, and the browser play suite with the accessibility audit                      |
| `tools`                  | repo scripts (the attribution hook, the Spar refresh)                                                                             |
| `vendor/spar`            | Spar, copied from `~/code/spar` and pinned to Effect 4.2.0                                                                        |

`kernel`, `primitives`, `framework`, `lint`, `testing`, `design-system` and `terminal` are shared foundations; every other package is a bounded context. Only `apps/storm` composes contexts.

## What the linter enforces

`packages/lint/house-rules.ts` is an oxlint JS plugin; each rule has fixtures in `packages/lint/fixtures/` checked by `packages/lint/house-rules.test.ts`. `packages/lint/layout.ts` decides which packages are contexts (any package not in the shared list, so a new package is a context by default), which files are entry points and which may import SQL.

| Rule                                                        | What it stops                                                                                                                                                  |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `house/boundaries`                                          | a package importing another context (`@storm/<context>` or a relative path into it); `effect/sql` outside `*Repo.ts`, `migrations.ts`, the framework and tests |
| `house/transports-from-contracts`                           | `Rpc.make`, `RpcGroup.make`, `Tool.make`, `Toolkit.make` and any `HttpApi*` outside `packages/framework/src/Action.ts`                                         |
| `house/run-at-entry-only`                                   | `Effect.run*` or `runMain` anywhere but `apps/*/src/main.ts`, `apps/*/src/client/main.ts` and `tools/` scripts                                                 |
| `house/deterministic`                                       | `Date`, `Date.now`, `Math.random`, `crypto.randomUUID`                                                                                                         |
| `house/no-casts`                                            | `as` and `<T>` casts (`as const` is fine)                                                                                                                      |
| `house/no-gen-wrapper`                                      | a function with parameters that only returns `Effect.gen` (use `Effect.fn`)                                                                                    |
| `house/no-loops`, `no-let`, `no-mutation`                   | loops, `let`/`var`, in-place array methods, property assignment, `Object.assign` onto existing values, `++`/`--`                                               |
| `house/no-comments`, `no-nested-if`, `no-multiline-logical` | comments, nested `if`, multi-line and/or chains                                                                                                                |

Also on: `typescript/no-explicit-any`, `typescript/consistent-type-definitions` (type), `typescript/no-non-null-assertion`, `import/no-cycle`, the correctness and suspicious categories (type-aware), and every `effecttsgo` rule listed as `error` in `packages/lint/oxlintrc.json`. The language service in each `tsconfig.json` has `diagnostics: false`, so Effect diagnostics come only from oxlint.

## What reviewers check instead

These need judgment, so they are not lint rules.

- Every value with domain meaning is branded; every key is a branded UUIDv7 made through the `Crypto` service (`SecureRandom`).
- Every resource is acquired in a scope, by the one module that owns that kind of resource.
- Each function reads at one level of abstraction: handlers orchestrate, services execute the domain, pure modules hold the rules, repositories hold SQL.
- No near-duplicate helpers; a second caller means one shared module.
- Spans: `Effect.fn` names match `Module.method`.
- Every test asserts an outcome a caller can observe and fails when that behaviour breaks.

## Public protocol rules

Public RPCs, schemas, stored data and events only grow: nothing is removed, renamed or given a new meaning. New fields are optional, migrations only add, and old messages are kept as fixtures that must keep decoding.
