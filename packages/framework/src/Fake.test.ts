import { assert, describe, it } from "@effect/vitest"
import { Duration, Effect, Ref } from "effect"
import { TestClock } from "effect/testing"
import * as Fake from "./Fake.ts"

describe("Fake.play", () => {
  it.effect("runs each step when the clock reaches its time, in time order whatever the listed order", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<string>>([])
      const note = (word: string) => Ref.update(seen, (all) => [...all, word])

      yield* Fake.play([
        Fake.step(Duration.seconds(20), note("third")),
        Fake.step(Duration.seconds(5), note("first")),
        Fake.step(Duration.seconds(10), note("second"))
      ])

      yield* TestClock.adjust(Duration.seconds(4))
      const before = yield* Ref.get(seen)
      yield* TestClock.adjust(Duration.seconds(6))
      const middle = yield* Ref.get(seen)
      yield* TestClock.adjust(Duration.seconds(10))
      const after = yield* Ref.get(seen)

      assert.deepStrictEqual(before, [])
      assert.deepStrictEqual(middle, ["first", "second"])
      assert.deepStrictEqual(after, ["first", "second", "third"])
    })
  )
})
