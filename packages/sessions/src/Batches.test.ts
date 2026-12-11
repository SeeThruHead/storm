import { assert, describe, it } from "@effect/vitest"
import { Effect, Schema, Stream } from "effect"
import { batches } from "./Batches.ts"

const grow = (lengths: ReadonlyArray<number>): ReadonlyArray<ReadonlyArray<ReadonlyArray<number>>> =>
  lengths.map((length) => [Array.from({ length }, (_, index) => index)])

const collected = (snapshots: ReadonlyArray<ReadonlyArray<ReadonlyArray<number>>>) =>
  Effect.map(Stream.runCollect(batches(Stream.fromIterable(snapshots))), (all) => Array.from(all))

const growing = (steps: ReadonlyArray<number>): ReadonlyArray<number> =>
  steps.reduce<ReadonlyArray<number>>((all, next) => [...all, (all.at(-1) ?? 0) + next], [0])

describe("batches", () => {
  it.effect("sends everything so far as the first batch, even when there is nothing yet", () =>
    Effect.gen(function* () {
      const some = yield* collected(grow([3]))
      const none = yield* collected(grow([0]))

      assert.deepStrictEqual(some, [[0, 1, 2]])
      assert.deepStrictEqual(none, [[]])
    })
  )

  it.effect("then sends only what each snapshot added, and nothing when it added nothing", () =>
    Effect.gen(function* () {
      const sent = yield* collected(grow([2, 2, 4, 5]))

      assert.deepStrictEqual(sent, [[0, 1], [2, 3], [4]])
    })
  )

  it.effect("puts what every part added into one batch, part by part", () =>
    Effect.gen(function* () {
      const sent = yield* collected([
        [[1, 2], []],
        [[1, 2], [10]],
        [
          [1, 2, 3],
          [10, 11]
        ]
      ])

      assert.deepStrictEqual(sent, [[1, 2], [10], [3, 11]])
    })
  )

  it.effect.prop(
    "joined together, the batches are the last snapshot",
    { steps: Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 20 }))) },
    Effect.fnUntraced(function* ({ steps }) {
      const snapshots = grow(growing(steps))
      const sent = yield* collected(snapshots)

      assert.deepStrictEqual(sent.flat(), snapshots.at(-1)?.[0] ?? [])
    })
  )
})
