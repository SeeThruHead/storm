import { assert, describe, it } from "@effect/vitest"
import * as GraphFake from "@storm/graph/Fake.ts"
import { start } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { Fact } from "@storm/timeline/Fact.ts"
import { DateTime, Effect, Exit, Layer, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"

import * as LogTimeline from "./LogTimeline.ts"
import * as SeededTimeline from "./SeededTimeline.ts"

const services = Layer.mergeAll(
  FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(":memory:"))),
  GraphFake.layer,
  SecureRandom.layerWebCrypto
)

const factOf = Schema.decodeUnknownOption(Schema.toCodecJson(Fact))

const seededFacts = Effect.gen(function* () {
  const log = yield* FactLog
  const stored = yield* log.after(start, Number.MAX_SAFE_INTEGER).pipe(Effect.orDie)

  return stored
    .filter((entry) => entry.kind === LogTimeline.seededKind)
    .flatMap((entry) => Option.toArray(factOf(entry.data)))
    .filter((fact) => fact.text.startsWith("seeded event "))
})

describe("SeededTimeline", () => {
  it.effect("seeds the asked number of events in order, oldest first, their times rising from the Clock to now", () =>
    Effect.gen(function* () {
      const now = yield* DateTime.now

      const facts = yield* seededFacts.pipe(
        Effect.provide(SeededTimeline.layer(SeededTimeline.home, SeededTimeline.SeedCount.make(12)))
      )

      const times = facts.map((fact) => DateTime.toEpochMillis(fact.at))

      assert.deepStrictEqual(
        facts.map((fact) => fact.text),
        Array.from({ length: 12 }, (_, index) => SeededTimeline.seededText(index + 1))
      )
      assert.deepStrictEqual(
        times,
        times.toSorted((left, right) => left - right)
      )
      assert.strictEqual(times.at(-1), DateTime.toEpochMillis(now))
      assert.isAtLeast(times[0] ?? 0, DateTime.toEpochMillis(now) - 3 * 60 * 60 * 1000)
    }).pipe(Effect.provide(services))
  )

  it.effect("seeds nothing unless asked", () =>
    Effect.gen(function* () {
      const facts = yield* seededFacts.pipe(Effect.provide(SeededTimeline.layer(SeededTimeline.home)))

      assert.deepStrictEqual(facts, [])
    }).pipe(Effect.provide(services))
  )

  it.effect("refuses to seed anything but the fake backend, so a real fact log is never seeded", () =>
    Effect.gen(function* () {
      const some = SeededTimeline.SeedCount.make(5)
      const onReal = yield* Effect.exit(SeededTimeline.seedsFor("real", some))
      const onFake = yield* SeededTimeline.seedsFor("fake", some)
      const realUnseeded = yield* SeededTimeline.seedsFor("real", SeededTimeline.noSeeds)

      assert.isTrue(Exit.isFailure(onReal))
      assert.strictEqual(onFake, some)
      assert.strictEqual(realUnseeded, SeededTimeline.noSeeds)
    })
  )
})
