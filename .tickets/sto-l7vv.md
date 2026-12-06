---
id: sto-l7vv
status: closed
deps: []
links: []
created: 2026-12-06T09:44:27Z
type: task
priority: 1
assignee: Shane Keulen
parent: sto-5jk5
tags: [client, spar]
---
# Refresh vendored Spar to upstream main and rewrite Storm's components on Component.make

Our copy is at 308c1d9; upstream main (b3254cf when measured, 426 commits and about 24k lines later) replaced the component API Storm is written on (upstream 8a03bde, 'Every component is Component.make'). compose, withProps, withEffectProps, withEffect, withHandlers, For and Show are gone. A component is now Effect.fn('Name')(generator, Effect.map(View.of(view))): the generator returns props, the view reads plain values (not Reactive props), lists are .map with key, conditionals are ternaries. 59 Storm files import spar (about 39 compose and 38 withProps uses). A trial refresh typechecked with about 190 errors in 18 design-system files, 423 in 38 apps/storm files and 226 in 26 apps/stories files; packages/terminal was clean. Patches: all five can be dropped. 0002's crash test no longer exists in that form, 0003 to 0005 are covered by upstream's Testing.mount default, and upstream's Part.host(tag, run) replaces 0001's Handle.whileAttached (Storm's terminal moves to it). The refresh tool needs one change: drop apps/demo/src/counter/CounterStore.ts from upstreamPaths and add packages/spar/test/gettingStarted.test.tsx to droppedPaths (that test imports the demo app, which can't resolve spar in Storm's isolated install). With that, all 2727 upstream Spar tests pass on Effect 4.2.0. Refresh from a clone of ~/code/spar at the chosen commit in ~/tmp, never from ~/code/spar's own checkout.

## Design

One PR, with client component work frozen while it's open (storm-lead). Starts once keeper's editor and Settings PRs are merged. Also migrates the devtools toggle.

## Acceptance Criteria

vendor/spar/UPSTREAM is upstream main; no patches unless one is needed for something upstream lacks; every Storm component written on Component.make; bun run check, bun run e2e and bun run stories pass; CHANGES.md records what was dropped and why.


## Notes

**2026-12-06T10:02:34Z**

Refresh to Spar main 204b6fd or later: it also carries the hydrate test fix (af66c5c, page read after the shown callback and report, not a 30 ms sleep) and PR 157 (handleSize and scrollArea tests stub MutationObserver, since happy-dom holds its listener by WeakRef).

**2026-12-06T11:42:30Z**

Refreshed to Spar main 6e54310 (204b6fd plus Spar PR 160, which has both build-check fixes). Upstream has since replaced Component.make with Effect.fn for components and plain functions for views, so Storm is written on that. No patches left: 0001 replaced by Part.host for the terminal pane, the rest upstream. check, e2e and stories pass; the client builds in about 8 s.
