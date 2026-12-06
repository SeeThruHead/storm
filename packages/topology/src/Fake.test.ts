import { assert, describe, it } from "@effect/vitest"
import { Duration, Effect, Fiber, Stream } from "effect"
import { TestClock } from "effect/testing"
import * as Fake from "./Fake.ts"
import { Topology } from "./Topology.ts"

const slicesShown = Effect.map(
  Topology.use((topology) => topology.slices),
  (slices) => slices.map((slice) => `${slice.display}: ${slice.process.name} (${slice.boundary})`)
)

describe("the Topology fake", () => {
  it.effect("starts with mockup-4's slices, each running its own process or the shared preset", () =>
    Effect.gen(function* () {
      const slices = yield* slicesShown

      assert.deepStrictEqual(slices, [
        "Storm: pm-preset (home)",
        "Homelab: lead-workers (home)",
        "Media: pm-preset (home)",
        "Atlas: chat-per-worktree (work)",
        "Beacon: pm-preset (work)"
      ])
    }).pipe(Effect.provide(Fake.layer))
  )

  it.effect("grows the Research slice when the clock reaches it, and tells watchers", () =>
    Effect.gen(function* () {
      const topology = yield* Topology
      const watching = yield* topology.graphChanges.pipe(Stream.take(2), Stream.runCollect, Effect.forkChild)

      yield* TestClock.adjust(Duration.subtract(Fake.researchArrives, Duration.seconds(1)))
      const before = yield* slicesShown
      yield* TestClock.adjust(Duration.seconds(1))
      const after = yield* slicesShown
      const seen = yield* Fiber.join(watching)

      assert.notInclude(before, "Research: pm-preset (home)")
      assert.include(after, "Research: pm-preset (home)")
      assert.deepStrictEqual(
        Array.from(seen, (graph) => "research-scout" in graph.nodes),
        [false, true]
      )
    }).pipe(Effect.provide(Fake.layer))
  )

  it.effect("serves the slices-only mapping", () =>
    Effect.gen(function* () {
      const mapping = yield* Topology.use((topology) => topology.mapping)

      assert.strictEqual(mapping.name, "Slices only")
      assert.deepStrictEqual(mapping.rules[0]?.place.sidebar, { as: "entry", rollup: "running" })
    }).pipe(Effect.provide(Fake.layer))
  )
})
