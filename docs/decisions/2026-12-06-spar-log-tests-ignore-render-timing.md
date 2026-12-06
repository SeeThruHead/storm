# Vendored Spar tests that count log entries ignore render timing

- **Date:** 2026-12-06
- **Who:** storm-lead
- **Decision:** A vendored Spar test that asserts an exact list of timeline or devtools entries sets `View.SlowAfter` to infinity, so a render that passes the 16 ms slow limit on a loaded runner adds no `waited` note to the list. Patch 0004 does this for `test/form.test.ts`, as 0003 did for `test/tools.test.ts`.
- **Why:** These tests are about which actions are logged, not how fast a component renders. Under CI load a first render can take 17 ms or more, which made main red twice with nothing in Storm changed. Spar's own `fork.test.ts` and `timeline.test.ts` already do this.
- **Alternatives:** Filter `waited` entries out of each assertion (the same effect, with more code in every test); raise the slow limit to a larger number (still fails on a slow enough runner); run Spar's tests serially in CI (slower for every run, and only lowers the odds).
