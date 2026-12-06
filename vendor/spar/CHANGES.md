# Spar in Storm

`vendor/spar/packages/spar` and `vendor/spar/packages/ui` are copies of `~/code/spar` at the commit in
`UPSTREAM`. `bun run spar:refresh` (`tools/spar-refresh.ts`) replaces them with the current upstream `HEAD`,
then applies every `patches/*.patch` in name order and runs `bun install`. Never edit the copies by hand:
put a source change in a patch here, and list it below so it can go back upstream.

## What the refresh changes, and why

- **Effect 4.2.0.** Upstream pins Effect 4.1.4. Every `effect` and `@effect/*` dependency is rewritten to
  4.2.0, and Storm's root `overrides` force one copy. All of Spar's own tests (337 in `spar`, plus `ui`)
  pass on 4.2.0 at 100% coverage with no source change, so there are no patches yet.
- **Storm's tool versions.** `@effect/tsgo` 0.76.0, `vitest` and `@vitest/coverage-istanbul` 5.1.2,
  `@types/bun` 1.4.5, matching the rest of the repo.
- **Typecheck and test only.** Storm runs Spar's `typecheck` and `test` (moon projects `spar-spar` and
  `spar-ui`), not its lint, format or mutation runs, which stay upstream's job. So `@spar/lint`, oxlint,
  oxfmt and the Stryker packages are dropped, with `packages/spar/tools`, `stryker.config.json` and
  `vitest.mutation.config.ts`.
- **moon project ids.** The folder names `spar` and `ui` would collide with Storm's own projects, so each
  `moon.yml` is regenerated with `id: spar-<name>` and file groups pointing under `/vendor/spar`.
- **One proof fixture.** `packages/spar/test/requirements.test.ts` reads
  `apps/demo/forbidden/child-needs-a-service.tsx` (and the store it imports), so those two files are copied
  to `vendor/spar/apps/demo` as they are.

## Patches

None.
