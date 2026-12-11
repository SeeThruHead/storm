import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Duration, Effect, Fiber, Layer, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { TestClock } from "effect/testing"
import * as Fake from "./Fake.ts"
import { Timeline } from "./Timeline.ts"

const fake = Fake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto))

const texts = (facts: ReadonlyArray<{ readonly text: string }>) => facts.map((fact) => fact.text)

describe("the Timeline fake", () => {
  it.effect("answers the three levels: everything, one slice, one agent, newest first", () =>
    Effect.gen(function* () {
      const timeline = yield* Timeline
      const everything = yield* timeline.facts({})
      const homelab = yield* timeline.facts({ slice: NodeName.make("homelab") })
      const worker = yield* timeline.facts({ actor: NodeName.make("storm-worker-1") })

      assert.strictEqual(everything.length, 23)
      assert.strictEqual(everything[0]?.text, "Reviewed PR 212: replay must sort by id")
      assert.deepStrictEqual(texts(homelab), [
        "Created HL-41 and assigned it to Shane",
        "Opened PR 88: pin the arr stack's digests",
        "Nightly Gitea snapshot on Unraid"
      ])
      assert.deepStrictEqual(texts(worker), ["Opened PR 212 for ST-131", "Moved ST-131 to In review"])
    }).pipe(Effect.provide(fake))
  )

  it.effect("filters by kind and by time window", () =>
    Effect.gen(function* () {
      const timeline = yield* Timeline
      const now = yield* DateTime.now
      const deploys = yield* timeline.facts({ kinds: ["deploy"] })
      const lastFive = yield* timeline.facts({ since: DateTime.subtract(now, { minutes: 5 }) })

      assert.strictEqual(deploys.length, 4)
      assert.deepStrictEqual(texts(lastFive), [
        "Reviewed PR 212: replay must sort by id",
        "Posted: herdr-core keeps a SQLite registry",
        "Posted: sidebar running on :5173",
        "Created HL-41 and assigned it to Shane"
      ])
    }).pipe(Effect.provide(fake))
  )

  it.effect("streams the matching facts oldest first, then new ones as the clock brings them", () =>
    Effect.gen(function* () {
      const timeline = yield* Timeline

      const watching = yield* timeline
        .factsLive({ kinds: ["deploy"] })
        .pipe(Stream.take(5), Stream.runCollect, Effect.forkChild)

      yield* TestClock.adjust(Duration.seconds(30))
      const seen = yield* Fiber.join(watching)
      const storm = yield* timeline.facts({ slice: NodeName.make("storm") })

      assert.deepStrictEqual(texts(seen), [
        "PR 1021 deployed to production behind a flag",
        "Ghost in the Shell added to Plex",
        "PR 207 merged; the storm node on STHDEV redeployed",
        "Nightly Gitea snapshot on Unraid",
        "PR 213 merged; ST-134 is done"
      ])
      assert.strictEqual(storm.length, 14)
    }).pipe(Effect.provide(fake))
  )
})
