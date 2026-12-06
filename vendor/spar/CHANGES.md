# Spar in Storm

`vendor/spar/packages/spar` is a copy of `~/code/spar` at the commit in `UPSTREAM`. `bun run spar:refresh`
(`tools/spar-refresh.ts`) replaces it with the current upstream `HEAD`, then applies every `patches/*.patch`
in name order and runs `bun install`. Never edit the copy by hand: put a source change in a patch here, and
list it below so it can go back upstream.

Only the framework is vendored. `@spar/ui` is left out: Storm's design system is written on Spar itself,
not as a themed Spar UI kit.

## What the refresh changes, and why

- **Effect 4.2.0.** Upstream pins Effect 4.2.0 too. Every `effect` and `@effect/*` dependency is still
  rewritten to Storm's pin, and Storm's root `overrides` force one copy. Every one of Spar's own tests
  passes in Storm.
- **Storm's tool versions.** `@effect/tsgo` 0.76.0, `vitest` and `@vitest/coverage-istanbul` 5.1.2,
  `@types/bun` 1.4.5, matching the rest of the repo.
- **Typecheck and test only.** Storm runs Spar's `typecheck` and `test` (moon project `spar-spar`), not
  its lint, format or mutation runs, which stay upstream's job. So `@spar/lint`, oxlint, oxfmt and the
  Stryker packages are dropped, with `packages/spar/tools`, `stryker.config.json` and
  `vitest.mutation.config.ts`.
- **moon project id.** The folder name `spar` is regenerated into `moon.yml` as `id: spar-spar`, with file
  groups pointing under `/vendor/spar`, so a vendored package can never collide with a Storm project.
- **One proof fixture.** `packages/spar/test/requirements.test.ts` reads
  `apps/demo/forbidden/child-needs-a-service.tsx`, so that file is copied to `vendor/spar/apps/demo` as it
  is. Upstream's fixture no longer imports the demo's counter store, so the store is no longer copied.
- **No getting-started test.** `packages/spar/test/gettingStarted.test.tsx` imports the demo app, which
  cannot resolve `spar` in Storm's isolated install, so it is dropped with the other upstream-only files.

## Patches

- **`0001-minified-build-tests-time-budget.patch`**: `test/minified.test.ts` runs one or two cold production `Bun.build`s inside a test. Alone they take about 1.3 s, but in Storm's CI, with every project's tests running at once, one took 5060 ms and failed vitest's default 5 s budget. The two tests now give themselves 30 s (`buildsWithin`). Upstream can take it as it is.

The refresh to upstream main 6e54310 dropped all eight earlier patches:

- **`0001-handle-while-attached.patch`**: upstream's `Part.host(tag, run)` does the same job (a scope for
  each node the element is attached to, closed when it leaves). Storm's terminal pane now hosts xterm.js
  through `Part.host("div", ...)`.
- **`0002-crash-test-waits-for-reports.patch`**: upstream's crash test no longer sleeps a fixed time.
- **`0003` to `0005`** (slow-render notes in exact log tests): upstream's `Testing.mount` sets
  `View.SlowAfter` to infinity unless a test provides it, which was 0005's backport and covers 0003 and
  0004.
- **`0006-requirements-walk-each-state-once.patch`** and **`0007-requirements-follow-each-declaration-once.patch`**:
  both are upstream in Spar PR 160 (eb2d963 and the follow-each-declaration change, merged in 6e54310).
  The client build takes about 8 seconds on this copy, inside CI's 2-minute limit.
- **`0008-devtools-alt-shift-d.patch`**: upstream's devtools open and close on Alt+Shift+D, which Storm's
  Ctrl+A D dispatches (sto-164d).
