import { describe, expect, it } from "@effect/vitest"
import { Array, Effect, Fiber, Layer, Ref, Scheduler, Schema } from "effect"
import { KeyValueStore } from "effect/persistence"
import { UiState, View } from "spar"
import * as Testing from "spar/testing"
import * as State from "../src/State.ts"

const writers = 20

const each = 25

const everyOne = Array.range(1, writers)

const yieldingOften = Effect.provideService(Scheduler.MaxOpsBeforeYield, 1)

const counted = (increment: Effect.Effect<void>) =>
  Effect.forEach(everyOne, () => Effect.forEach(Array.range(1, each), () => increment), {
    concurrency: "unbounded",
    discard: true,
  })

const Tally = Effect.fn("Tally")(
  function* () {
    const count = yield* UiState.make("count", Schema.Int, 0)

    const increment = Effect.fnUntraced(function* () {
      yield* UiState.update(count, (now) => now + 1)
    })

    yield* yieldingOften(counted(increment()))

    return { count: UiState.value(count) }
  },
  Effect.map(View.of(({ count }) => <output aria-label="Tally">{count}</output>)),
)

describe("writes to one slot from many fibers", () => {
  it.effect("lose none, however often the fibers take turns", () =>
    Effect.gen(function* () {
      const state = yield* State.current
      const count = yield* state.slot(["count"], Schema.Int, 0)

      yield* yieldingOften(counted(count.update("counted", (now) => now + 1)))

      expect(yield* count.value.get).toBe(writers * each)
    }).pipe(Effect.scoped, Effect.provide(State.layer)),
  )

  it.effect("leave a saved slot's storage on the last value", () =>
    Effect.gen(function* () {
      const state = yield* State.current
      const count = yield* state.slot(["count"], Schema.Int, 0, "count")

      yield* yieldingOften(counted(count.update("counted", (now) => now + 1)))

      const store = yield* KeyValueStore.KeyValueStore

      expect([yield* count.value.get, yield* store.get("count")]).toEqual([
        writers * each,
        String(writers * each),
      ])
    }).pipe(
      Effect.scoped,
      Effect.provide(
        Layer.mergeAll(State.layer, State.saved).pipe(
          Layer.provideMerge(KeyValueStore.layerMemory),
        ),
      ),
    ),
  )

  it.live("leave storage on the last value when an older save is slower", () =>
    Effect.gen(function* () {
      const entries = yield* Ref.make<Record<string, string>>({})
      const sets = yield* Ref.make(0)
      const slowFirst = KeyValueStore.makeStringOnly({
        get: (key) => Effect.map(Ref.get(entries), (now) => now[key]),
        set: (key, value) =>
          Effect.flatMap(
            Ref.getAndUpdate(sets, (count) => count + 1),
            (count) =>
              Effect.andThen(
                Effect.sleep(count === 0 ? "50 millis" : "0 millis"),
                Ref.update(entries, (now) => ({ ...now, [key]: value })),
              ),
          ),
        remove: () => Effect.void,
        clear: Effect.void,
        size: Effect.succeed(0),
        keys: Effect.succeed([]),
      })
      const saving = Layer.mergeAll(State.layer, State.saved).pipe(
        Layer.provideMerge(Layer.succeed(KeyValueStore.KeyValueStore, slowFirst)),
      )

      yield* Effect.gen(function* () {
        const state = yield* State.current
        const count = yield* state.slot(["count"], Schema.Int, 0, "count")
        const first = yield* Effect.forkChild(count.update("counted", (now) => now + 1))

        yield* Effect.sleep("10 millis")
        yield* count.update("counted", (now) => now + 1)
        yield* Fiber.join(first)

        expect([yield* count.value.get, (yield* Ref.get(entries))["count"]]).toEqual([2, "2"])
      }).pipe(Effect.scoped, Effect.provide(saving))
    }),
  )

  it.live("lose none through UI state either", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Tally)

      const tally = yield* Testing.find("status", "Tally")

      yield* Testing.eventually(() => expect(tally.textContent).toBe(String(writers * each)))
    }).pipe(Effect.provide(State.layer)),
  )
})
