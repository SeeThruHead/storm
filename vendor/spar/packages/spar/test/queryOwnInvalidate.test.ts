import { describe, expect, it } from "@effect/vitest"
import { Context, Effect, Layer, Option, Ref, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { Query, State, Timeline } from "spar"
import { statusOf, valueOf } from "./results.ts"

class Server extends Context.Service<
  Server,
  {
    readonly asked: Ref.Ref<ReadonlyArray<string>>
    readonly inStock: Ref.Ref<Effect.Effect<void>>
    readonly inOrders: Ref.Ref<Effect.Effect<void>>
  }
>()("test/queryOwnInvalidate/Server") {
  static readonly layer = Layer.effect(
    Server,
    Effect.all({
      asked: Ref.make<ReadonlyArray<string>>([]),
      inStock: Ref.make<Effect.Effect<void>>(Effect.void),
      inOrders: Ref.make<Effect.Effect<void>>(Effect.void),
    }),
  )
}

const most = 20

const given = Effect.fnUntraced(function* (what: string, also: Ref.Ref<Effect.Effect<void>>) {
  const server = yield* Server
  const before = yield* Ref.getAndUpdate(server.asked, (all) => [...all, what])

  yield* Effect.yieldNow
  if (before.length < most) yield* Effect.flatten(Ref.get(also))

  return before.length + 1
})

class Stock extends Query.Tag<Stock>()("test/Stock", {
  input: Schema.String,
  success: Schema.Finite,
  failure: Schema.Never,
  staleAfter: "1 minute",
  load: (shelf) => Effect.flatMap(Server, (server) => given(`stock ${shelf}`, server.inStock)),
}) {}

class Orders extends Query.Tag<Orders>()("test/Orders", {
  input: Schema.Void,
  success: Schema.Finite,
  failure: Schema.Never,
  staleAfter: "1 minute",
  load: () => Effect.flatMap(Server, (server) => given("orders", server.inOrders)),
}) {}

class Till extends Context.Service<
  Till,
  {
    readonly stockSaved: Effect.Effect<void>
    readonly ordersSaved: Effect.Effect<void>
  }
>()("test/queryOwnInvalidate/Till") {
  static readonly layer = Layer.effect(
    Till,
    Effect.gen(function* () {
      const services = yield* Effect.context<Stock | Orders>()

      return Till.of({
        stockSaved: Effect.provideContext(Stock.invalidate, services),
        ordersSaved: Effect.provideContext(Orders.invalidate, services),
      })
    }),
  )
}

const reports = Effect.gen(function* () {
  const noted = yield* Ref.make<ReadonlyArray<Timeline.Noted>>([])

  return {
    layer: Layer.succeed(
      Timeline.Recorder,
      Option.some((seen: Timeline.Noted) => Ref.update(noted, (all) => [...all, seen])),
    ),
    said: Effect.map(Ref.get(noted), (all) =>
      all.filter((seen) => seen.kind === "noticed").map(({ name, detail }) => ({ name, detail })),
    ),
  }
})

const layerWith = (recorder: Layer.Layer<never>) =>
  Till.layer.pipe(
    Layer.provideMerge(Layer.mergeAll(Stock.live, Orders.live)),
    Layer.provideMerge(Server.layer),
    Layer.provideMerge(Layer.merge(SecureRandom.layerWebCrypto, recorder)),
    Layer.provideMerge(State.layer),
  )

const settled = Effect.repeat(Effect.yieldNow, { times: 300 })

const asked = Effect.flatMap(Server, (server) => Ref.get(server.asked))

const stockLoadDoes = (does: Effect.Effect<void>) =>
  Effect.flatMap(Server, (server) => Ref.set(server.inStock, does))

const ordersLoadDoes = (does: Effect.Effect<void>) =>
  Effect.flatMap(Server, (server) => Ref.set(server.inOrders, does))

const refusal = (loads: string, query: string) => ({
  name: `${query}/invalidate`,
  detail: {
    code: "SPAR_QUERY_INVALIDATES_ITSELF",
    said: `${query} was invalidated from its own load (${loads}), which would load it again without end. That invalidate was refused: nothing was loaded again.`,
    in: "",
    at: "",
  },
})

describe("a query whose own load invalidates it", () => {
  it.effect("loads once, shows what it loaded, and says which query it is", () =>
    Effect.gen(function* () {
      const { layer, said } = yield* reports

      yield* Effect.gen(function* () {
        yield* stockLoadDoes((yield* Till).stockSaved)

        const stock = yield* Stock.ask("a")

        yield* settled
        expect(yield* asked).toEqual(["stock a"])
        expect([yield* valueOf(stock).get, yield* statusOf(stock).get]).toEqual([1, "loaded"])
        expect(yield* said).toEqual([refusal("test/Stock", "test/Stock")])
      }).pipe(Effect.scoped, Effect.provide(layerWith(layer)))
    }),
  )

  it.effect("does not keep two of its inputs loading each other", () =>
    Effect.gen(function* () {
      const { layer, said } = yield* reports

      yield* Effect.gen(function* () {
        yield* stockLoadDoes((yield* Till).stockSaved)
        yield* Stock.ask("a")
        yield* Stock.ask("b")
        yield* settled
        expect(yield* asked).toEqual(["stock a", "stock b"])
        expect(yield* said).toHaveLength(2)
      }).pipe(Effect.scoped, Effect.provide(layerWith(layer)))
    }),
  )

  it.effect(
    "is refused each time it is loaded, and an invalidate from outside still loads it",
    () =>
      Effect.gen(function* () {
        const { layer, said } = yield* reports

        yield* Effect.gen(function* () {
          const till = yield* Till

          yield* stockLoadDoes(till.stockSaved)
          yield* Stock.ask("a")
          yield* till.stockSaved
          yield* settled
          expect(yield* asked).toEqual(["stock a", "stock a"])
          expect(yield* said).toHaveLength(2)
        }).pipe(Effect.scoped, Effect.provide(layerWith(layer)))
      }),
  )

  it.effect("may invalidate another query", () =>
    Effect.gen(function* () {
      const { layer, said } = yield* reports

      yield* Effect.gen(function* () {
        yield* Orders.ask()
        yield* settled
        yield* stockLoadDoes((yield* Till).ordersSaved)
        yield* Stock.ask("a")
        yield* settled
        expect(yield* asked).toEqual(["orders", "stock a", "orders"])
        expect(yield* said).toEqual([])
      }).pipe(Effect.scoped, Effect.provide(layerWith(layer)))
    }),
  )

  it.effect("is refused too where the load that invalidates it was begun by its own", () =>
    Effect.gen(function* () {
      const { layer, said } = yield* reports

      yield* Effect.gen(function* () {
        const till = yield* Till

        yield* Orders.ask()
        yield* settled
        yield* stockLoadDoes(till.ordersSaved)
        yield* ordersLoadDoes(till.stockSaved)
        yield* Stock.ask("a")
        yield* settled
        expect(yield* asked).toEqual(["orders", "stock a", "orders"])
        expect(yield* said).toEqual([refusal("test/Stock > test/Orders", "test/Stock")])
      }).pipe(Effect.scoped, Effect.provide(layerWith(layer)))
    }),
  )
})
