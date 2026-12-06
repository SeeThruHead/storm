import { describe, expect, it } from "@effect/vitest"
import { Context, Deferred, Effect, Exit, Layer, Ref, Schema, Scope } from "effect"
import { SecureRandom } from "effect/crypto"
import { Query, State } from "spar"
import { errorOf, statusOf, valueOf } from "./results.ts"

type Load = { readonly seen: number; readonly answer: Deferred.Deferred<number, string> }

class Server extends Context.Service<
  Server,
  {
    readonly stock: Ref.Ref<number>
    readonly running: Ref.Ref<ReadonlyArray<Load>>
    readonly started: Ref.Ref<number>
  }
>()("test/queryAgain/Server") {
  static readonly layer = Layer.effect(
    Server,
    Effect.all({
      stock: Ref.make(0),
      running: Ref.make<ReadonlyArray<Load>>([]),
      started: Ref.make(0),
    }),
  )
}

class Stock extends Query.Tag<Stock>()("test/queryAgain/Stock", {
  input: Schema.Void,
  success: Schema.Finite,
  failure: Schema.String,
  staleAfter: "1 minute",
  load: Effect.fnUntraced(function* () {
    const server = yield* Server
    const seen = yield* Ref.get(server.stock)
    const answer = yield* Deferred.make<number, string>()

    yield* Ref.update(server.running, (all) => [...all, { seen, answer }])
    yield* Ref.update(server.started, (count) => count + 1)

    return yield* Deferred.await(answer)
  }),
}) {}

const layer = Stock.live.pipe(
  Layer.provideMerge(Server.layer),
  Layer.provideMerge(SecureRandom.layerWebCrypto),
  Layer.provideMerge(State.layer),
)

const settled = Effect.repeat(Effect.yieldNow, { times: 20 })

const started = Effect.flatMap(Server, (server) => Ref.get(server.started))

const saved = (stock: number) => Effect.flatMap(Server, (server) => Ref.set(server.stock, stock))

const finished = Effect.fnUntraced(function* (answer: (load: Load) => Effect.Effect<boolean>) {
  const server = yield* Server
  const loads = yield* Ref.getAndSet(server.running, [])

  yield* Effect.forEach(loads, answer, { discard: true })
  yield* settled
})

const answered = finished((load) => Deferred.succeed(load.answer, load.seen))

const refused = finished((load) => Deferred.fail(load.answer, "offline"))

const patched = (stock: number) => Stock.patch(undefined, () => stock)

const opened = Effect.gen(function* () {
  const scope = yield* Scope.make()
  const handle = yield* Effect.provideService(Stock.ask(), Scope.Scope, scope)

  yield* settled

  return { handle, leave: Effect.andThen(Scope.close(scope, Exit.void), settled) }
})

const invalidated = Effect.andThen(Stock.invalidate, settled)

describe("a query made out of date while it is loading", () => {
  it.effect("loads once more, and a value shown ahead of the server does not stay", () =>
    Effect.gen(function* () {
      const { handle } = yield* opened

      yield* answered
      yield* handle.refetch
      yield* settled
      yield* patched(9)
      yield* saved(10)
      yield* invalidated
      yield* answered
      expect([yield* valueOf(handle).get, yield* statusOf(handle).get]).toEqual([9, "loading"])

      yield* answered
      expect([yield* valueOf(handle).get, yield* statusOf(handle).get]).toEqual([10, "loaded"])
      expect(yield* started).toBe(3)
    }).pipe(Effect.provide(layer)),
  )

  it.effect("loads once more however often it is made out of date, and then no more", () =>
    Effect.gen(function* () {
      const { handle } = yield* opened

      yield* saved(1)
      yield* invalidated
      yield* saved(2)
      yield* invalidated
      expect(yield* started).toBe(1)

      yield* answered
      expect([yield* started, yield* valueOf(handle).get]).toEqual([2, 0])

      yield* answered
      expect([yield* started, yield* valueOf(handle).get]).toEqual([2, 2])
      expect(yield* statusOf(handle).get).toBe("loaded")
    }).pipe(Effect.provide(layer)),
  )

  it.effect("loads once more when that load fails", () =>
    Effect.gen(function* () {
      const { handle } = yield* opened

      yield* invalidated
      yield* refused
      expect([yield* started, yield* statusOf(handle).get]).toEqual([2, "loading"])
      expect(yield* errorOf(handle).get).toBe("offline")

      yield* answered
      expect([yield* started, yield* statusOf(handle).get]).toEqual([2, "loaded"])
      expect(yield* errorOf(handle).get).toBeNull()
    }).pipe(Effect.provide(layer)),
  )

  it.effect("takes what it loads after a load that failed under a patch", () =>
    Effect.gen(function* () {
      const { handle } = yield* opened

      yield* answered
      yield* handle.refetch
      yield* settled
      yield* patched(9)
      yield* saved(10)
      yield* invalidated
      yield* refused
      expect([yield* valueOf(handle).get, yield* statusOf(handle).get]).toEqual([9, "loading"])

      yield* answered
      expect([yield* valueOf(handle).get, yield* statusOf(handle).get]).toEqual([10, "loaded"])
    }).pipe(Effect.provide(layer)),
  )

  it.effect("loads once more again when it is made out of date during that load too", () =>
    Effect.gen(function* () {
      const { handle } = yield* opened

      yield* invalidated
      yield* answered
      yield* patched(5)
      yield* saved(6)
      yield* invalidated
      yield* answered
      expect([yield* started, yield* valueOf(handle).get]).toEqual([3, 5])

      yield* answered
      expect([yield* started, yield* valueOf(handle).get]).toEqual([3, 6])
    }).pipe(Effect.provide(layer)),
  )

  it.effect("waits to be asked for when nothing uses it any more", () =>
    Effect.gen(function* () {
      const { leave } = yield* opened

      yield* saved(4)
      yield* invalidated
      yield* leave
      yield* answered
      expect(yield* started).toBe(1)

      const back = yield* opened

      expect(yield* started).toBe(2)
      yield* answered
      expect(yield* valueOf(back.handle).get).toBe(4)
      expect(yield* started).toBe(2)
    }).pipe(Effect.provide(layer)),
  )

  it.effect("loads once more when it is used again before that load answers", () =>
    Effect.gen(function* () {
      const { leave } = yield* opened

      yield* leave
      yield* saved(4)
      yield* invalidated

      const back = yield* opened

      yield* answered
      yield* answered
      expect([yield* started, yield* valueOf(back.handle).get]).toEqual([2, 4])
    }).pipe(Effect.provide(layer)),
  )

  it.effect("is asked once when a load that nothing made out of date answers", () =>
    Effect.gen(function* () {
      const { handle } = yield* opened

      yield* handle.refetch
      yield* answered
      expect([yield* started, yield* statusOf(handle).get]).toEqual([1, "loaded"])
    }).pipe(Effect.provide(layer)),
  )
})

const Step = Schema.Literals(["patch", "send", "refetch", "answer", "refuse", "leave", "return"])

type Step = typeof Step.Type

describe("every order of patches, saves, loads and readers", () => {
  it.effect.prop(
    "ends on what the server has, and a load began after the last save",
    { steps: Schema.Array(Step).check(Schema.isMinLength(16)) },
    Effect.fnUntraced(function* ({ steps }) {
      const server = yield* Server
      const reader = yield* Ref.make(yield* opened)
      const isHere = yield* Ref.make(true)
      const last = yield* Ref.make(0)
      const unsent = yield* Ref.make<ReadonlyArray<number>>([])
      const startedBySave = yield* Ref.make(0)
      const send = Effect.gen(function* () {
        const waiting = yield* Ref.getAndUpdate(unsent, (all) => all.slice(1))

        yield* Effect.forEach(
          waiting.slice(0, 1),
          Effect.fnUntraced(function* (stock) {
            yield* Ref.set(server.stock, stock)
            yield* Ref.set(startedBySave, yield* Ref.get(server.started))
            yield* invalidated
          }),
          { discard: true },
        )
      })
      const patch = Effect.gen(function* () {
        const stock = yield* Ref.updateAndGet(last, (value) => value + 1)

        yield* patched(stock)
        yield* Ref.update(unsent, (all) => [...all, stock])
      })
      const whenHere = (here: boolean, effect: Effect.Effect<void, never, Server | Stock>) =>
        Effect.flatMap(Ref.get(isHere), (now) => (now === here ? effect : Effect.void))
      const leave = Effect.andThen(
        Effect.flatMap(Ref.get(reader), (now) => now.leave),
        Ref.set(isHere, false),
      )
      const comeBack = Effect.andThen(
        Effect.flatMap(opened, (next) => Ref.set(reader, next)),
        Ref.set(isHere, true),
      )
      const taking: Record<Step, Effect.Effect<void, never, Server | Stock>> = {
        patch,
        send,
        refetch: whenHere(
          true,
          Effect.andThen(
            Effect.flatMap(Ref.get(reader), (now) => now.handle.refetch),
            settled,
          ),
        ),
        answer: answered,
        refuse: refused,
        leave: whenHere(true, leave),
        return: whenHere(false, comeBack),
      }

      yield* Effect.forEach(steps, (step) => taking[step], { discard: true })
      yield* Effect.repeat(send, { times: steps.length })
      yield* whenHere(false, comeBack)
      yield* answered
      yield* answered

      const { handle } = yield* Ref.get(reader)
      const hasSaved = (yield* Ref.get(server.stock)) > 0
      const error = yield* errorOf(handle).get

      expect(yield* Ref.get(server.running)).toEqual([])
      expect(yield* statusOf(handle).get).toBe(error === null ? "loaded" : "failed")
      if (hasSaved) {
        expect(yield* Ref.get(server.started)).toBeGreaterThan(yield* Ref.get(startedBySave))
      }
      if (error === null) {
        expect(yield* valueOf(handle).get).toBe(yield* Ref.get(server.stock))
      }
    }, Effect.provide(layer)),
    { timeout: 30_000, arbitrary: { runs: 300 } },
  )
})
