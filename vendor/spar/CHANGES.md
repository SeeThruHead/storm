# Spar in Storm

`vendor/spar/packages/spar` is a copy of `~/code/spar` at the commit in `UPSTREAM`. `bun run spar:refresh`
(`tools/spar-refresh.ts`) replaces it with the current upstream `HEAD`, then applies every `patches/*.patch`
in name order and runs `bun install`. Never edit the copy by hand: put a source change in a patch here, and
list it below so it can go back upstream.

Only the framework is vendored. `@spar/ui` is left out: Storm's design system is written on Spar itself,
not as a themed Spar UI kit.

## What the refresh changes, and why

- **Effect 4.2.0.** Upstream pins Effect 4.1.4. Every `effect` and `@effect/*` dependency is rewritten to
  4.2.0, and Storm's root `overrides` force one copy. All 337 of Spar's own tests pass on 4.2.0 at 100%
  coverage with no source change, so there are no patches yet.
- **Storm's tool versions.** `@effect/tsgo` 0.76.0, `vitest` and `@vitest/coverage-istanbul` 5.1.2,
  `@types/bun` 1.4.5, matching the rest of the repo.
- **Typecheck and test only.** Storm runs Spar's `typecheck` and `test` (moon project `spar-spar`), not
  its lint, format or mutation runs, which stay upstream's job. So `@spar/lint`, oxlint, oxfmt and the
  Stryker packages are dropped, with `packages/spar/tools`, `stryker.config.json` and
  `vitest.mutation.config.ts`.
- **moon project id.** The folder name `spar` is regenerated into `moon.yml` as `id: spar-spar`, with file
  groups pointing under `/vendor/spar`, so a vendored package can never collide with a Storm project.
- **One proof fixture.** `packages/spar/test/requirements.test.ts` reads
  `apps/demo/forbidden/child-needs-a-service.tsx` (and the store it imports), so those two files are copied
  to `vendor/spar/apps/demo` as they are.

## Patches

- **`0001-handle-while-attached.patch`**: `Handle.whileAttached(handle, use)` runs `use(node)` in its own
  scope for each node the handle is attached to, once the node is on the page, and closes that scope when
  the node leaves or another takes its place. It is how a view hosts a widget that owns its own DOM, such as
  the xterm.js terminal: the widget is built on attach and disposed on detach, and no view code touches the
  node. `test/whileAttached.test.tsx` shows a node attached, released when hidden, and attached again when
  shown. To go upstream.
- **`0002-crash-test-waits-for-reports.patch`**: `test/crash.test.ts` "a value that cannot be shown and a
  load that dies behind a placeholder are reported" slept a fixed 50 ms before reading the crash reports.
  On a loaded CI runner the second report ("report never loaded") sometimes landed later, and the test
  failed with only the first (Storm main run 4727, after both retries). It now waits until two reports
  have arrived, checking every 5 ms for up to 2 seconds, and fails on timeout. Test only. To go upstream.
- **`0003-devtools-test-ignores-slow-renders.patch`**: `test/tools.test.ts` "once installed, an app that
  never mentions them gets the tools and the one log" checks the devtools log holds exactly three entries.
  On a loaded CI runner a render took 17 ms, over `View.SlowAfter`'s 16 ms default, so Spar logged a
  `SPAR_COMPONENT_WAITED` entry first and the test saw four (Storm PR run 4732). The test's layer now sets
  `View.SlowAfter` to infinity, as `fork.test.ts` and `timeline.test.ts` already do, because it is about
  the log of actions, not render timing. Test only. To go upstream.
- **`0004-form-test-ignores-slow-renders.patch`**: `test/form.test.ts` "typing, leaving a field and a
  refused submit are in the log, and can be put back" checks the timeline holds exactly two form entries.
  On a loaded CI runner the first render passed `View.SlowAfter`'s 16 ms default, so Spar noted
  `waited SignupView` first and the test saw three (Storm main run 4821, after both retries; the same
  test as sto-s50m). The test now sets `View.SlowAfter` to infinity, as 0003 does, because it is about
  the form's log, not render timing. Test only. To go upstream.
- **`0005-testing-mount-ignores-slow-renders.patch`**: a backport of upstream Spar 28cdeaa ("spar/testing's
  mount reports no slow component unless a test sets the limit", merged in b3254cf). `Testing.mount`, and
  so `Testing.render`, starts from `View.SlowAfter` set to infinity, and a limit the test provides still
  wins. `test/waited.test.ts`, the test of the slow note, sets 16 ms itself, and a new case proves a slow
  component under the plain mount notes nothing. This closes the class behind 0003 and 0004 (sto-onya):
  seven test files assert exact `Timeline.Recorder` lists, and none can now see a slow-render note unless
  it asks for one. 0002 to 0004 stay until the refresh to upstream's main (sto-l7vv), which drops all
  four earlier patches. Already upstream.
