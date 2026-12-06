import { assert, describe, it } from "@effect/vitest"
import { Duration, Effect, Ref, Stream } from "effect"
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

describe("Fake.cycle", () => {
  it.effect("plays its steps again every period, at the same offsets", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<string>>([])
      const note = (word: string) => Ref.update(seen, (all) => [...all, word])

      yield* Fake.cycle(Duration.seconds(10), [
        Fake.step(Duration.seconds(7), note("b")),
        Fake.step(Duration.seconds(2), note("a"))
      ])

      yield* TestClock.adjust(Duration.seconds(10))
      const once = yield* Ref.get(seen)
      yield* TestClock.adjust(Duration.seconds(2))
      const again = yield* Ref.get(seen)
      yield* TestClock.adjust(Duration.seconds(8))
      const twice = yield* Ref.get(seen)

      assert.deepStrictEqual(once, ["a", "b"])
      assert.deepStrictEqual(again, ["a", "b", "a"])
      assert.deepStrictEqual(twice, ["a", "b", "a", "b"])
    })
  )
})

describe("Fake.appended", () => {
  it.effect("turns growing snapshots into each item once, in order", () =>
    Effect.gen(function* () {
      const items = yield* Stream.runCollect(Fake.appended(Stream.make([1], [1, 2, 3], [1, 2, 3], [1, 2, 3, 4])))

      assert.deepStrictEqual(Array.from(items), [1, 2, 3, 4])
    })
  )
})
