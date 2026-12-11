import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { SystemActor } from "@storm/kernel/Actor.ts"
import { ActionKey } from "@storm/kernel/Ids.ts"
import { Array as Arr, Duration, Effect, FileSystem, HashMap, Layer, Option, Path, Ref, Schema } from "effect"
import { TestClock } from "effect/testing"
import { ActionKeysRepo } from "./ActionKeysRepo.ts"
import { CurrentActor } from "./Identity.ts"
import * as Keyed from "./Keyed.ts"
import { KeyReused } from "./KeyReused.ts"
import { ActionKeys, keyed, keptFor } from "./Once.ts"

const key = ActionKey.make("019ad3a0-0000-7000-8000-0000000000a1")

const keys: ReadonlyArray<ActionKey> = [
  key,
  ActionKey.make("019ad3a0-0000-7000-8000-0000000000a2"),
  ActionKey.make("019ad3a0-0000-7000-8000-0000000000a3"),
  ActionKey.make("019ad3a0-0000-7000-8000-0000000000a4")
]

const shane = SystemActor.make({ name: "shane" })

const stranger = SystemActor.make({ name: "stranger" })

const inMemory = ActionKeys.layer.pipe(Layer.provide(ActionKeysRepo.memory))

const saying = {
  description: "Say something.",
  payload: Schema.Struct({ key: Schema.optionalKey(ActionKey) }),
  success: Schema.Struct({ said: Schema.String, run: Schema.Int }),
  error: Schema.Never,
  keyedBy: "key"
} as const

const Say = Keyed.command("Say", saying)

const Shout = Keyed.command("Shout", saying)

const said = keyed(Say)

const shown = (answer: { readonly said: string; readonly run: number }) => [answer.said, answer.run]

const counted = (runs: Ref.Ref<number>, text: string) =>
  Effect.map(
    Ref.updateAndGet(runs, (count) => count + 1),
    (run) => ({ said: text, run })
  )

const asShane = Effect.provideService(CurrentActor, shane)

describe("an action sent with a key", () => {
  it.effect("runs once however many times its key is sent, and every send answers with the first result", () =>
    Effect.gen(function* () {
      const runs = yield* Ref.make(0)

      const first = yield* said({ key }, counted(runs, "hello"))
      const again = yield* said({ key }, counted(runs, "something else"))

      assert.deepStrictEqual(again, first)
      assert.deepStrictEqual(shown(first), ["hello", 1])
      const total = yield* Ref.get(runs)
      assert.strictEqual(total, 1)
    }).pipe(asShane, Effect.provide(inMemory))
  )

  it.effect("runs every time it is sent with no key", () =>
    Effect.gen(function* () {
      const runs = yield* Ref.make(0)

      yield* said({}, counted(runs, "hello"))
      yield* said({}, counted(runs, "hello"))

      const total = yield* Ref.get(runs)
      assert.strictEqual(total, 2)
    }).pipe(asShane, Effect.provide(inMemory))
  )

  it.effect("is run again when the first try failed, since a failed action did nothing", () =>
    Effect.gen(function* () {
      const runs = yield* Ref.make(0)

      const failed = yield* Effect.flip(said({ key }, Effect.andThen(counted(runs, "hello"), Effect.fail("down"))))
      const retried = yield* said({ key }, counted(runs, "hello"))

      assert.strictEqual(failed, "down")
      assert.deepStrictEqual(shown(retried), ["hello", 2])
    }).pipe(asShane, Effect.provide(inMemory))
  )

  it.effect("refuses its key from someone else or for another action, and never hands over the first result", () =>
    Effect.gen(function* () {
      const runs = yield* Ref.make(0)
      yield* said({ key }, counted(runs, "hello"))

      const fromStranger = yield* Effect.flip(
        said({ key }, counted(runs, "hello")).pipe(Effect.provideService(CurrentActor, stranger))
      )

      const forAnother = yield* Effect.flip(keyed(Shout)({ key }, counted(runs, "HELLO")))

      assert.isTrue(Schema.is(KeyReused)(fromStranger))
      assert.isTrue(Schema.is(KeyReused)(forAnother))
      const total = yield* Ref.get(runs)
      assert.strictEqual(total, 1)
    }).pipe(asShane, Effect.provide(inMemory))
  )

  it.effect("is still known after Storm restarts, so a retry after a lost answer does nothing again", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const folder = yield* fs.makeTempDirectoryScoped()
      const stored = ActionKeys.layer.pipe(Layer.provide(ActionKeysRepo.sqlite(path.join(folder, "keys.db"))))
      const runs = yield* Ref.make(0)

      const first = yield* said({ key }, counted(runs, "hello")).pipe(Effect.provide(stored))
      const afterRestart = yield* said({ key }, counted(runs, "hello")).pipe(Effect.provide(stored))

      assert.deepStrictEqual(afterRestart, first)
      const total = yield* Ref.get(runs)
      assert.strictEqual(total, 1)
    }).pipe(asShane, Effect.provide(BunServices.layer))
  )

  it.effect("is forgotten after thirty days, and not before", () =>
    Effect.gen(function* () {
      const runs = yield* Ref.make(0)
      yield* said({ key }, counted(runs, "hello"))

      yield* TestClock.adjust(Duration.subtract(keptFor, Duration.days(1)))
      yield* said({ key }, counted(runs, "hello"))
      const withinWindow = yield* Ref.get(runs)
      yield* TestClock.adjust(Duration.days(2))
      yield* said({ key }, counted(runs, "hello"))

      assert.strictEqual(withinWindow, 1)
      const total = yield* Ref.get(runs)
      assert.strictEqual(total, 2)
    }).pipe(asShane, Effect.provide(inMemory))
  )

  it.effect.prop(
    "sent many times at once, each key runs once and every send gets its key's first result",
    { picks: Schema.NonEmptyArray(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: keys.length - 1 }))) },
    ({ picks }) =>
      Effect.gen(function* () {
        const runs = yield* Ref.make(HashMap.empty<ActionKey, number>())

        const ranFor = (picked: ActionKey) =>
          Effect.yieldNow.pipe(
            Effect.andThen(
              Ref.modify(runs, (all) => {
                const count = Option.getOrElse(HashMap.get(all, picked), () => 0) + 1

                return [{ said: picked, run: count }, HashMap.set(all, picked, count)] as const
              })
            )
          )

        const sent = picks.map((pick) => keys[pick] ?? key)

        const answers = yield* Effect.forEach(sent, (picked) => said({ key: picked }, ranFor(picked)), {
          concurrency: "unbounded"
        })

        const counts = yield* Ref.get(runs)
        assert.deepStrictEqual(
          Arr.dedupe(sent).map((picked) => HashMap.get(counts, picked)),
          Arr.dedupe(sent).map(() => Option.some(1))
        )
        assert.deepStrictEqual(
          answers.map(shown),
          sent.map((picked) => [picked, 1])
        )
      }).pipe(asShane, Effect.provide(inMemory))
  )
})
