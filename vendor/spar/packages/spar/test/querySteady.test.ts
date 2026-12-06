import { describe, expect, it, vi } from "@effect/vitest"
import { screen } from "@testing-library/dom"
import { Context, Deferred, Effect, Layer, Option, Ref, Schema, SchemaGetter, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { TestClock } from "effect/testing"
import { AsyncResult } from "effect/reactivity"
import { Query, Reactive, State } from "spar"
import * as Testing from "spar/testing"
import { PagesView } from "./QuerySteadyKit.tsx"

const decoded = vi.fn((name: string) => name)

const Room = Schema.String.pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform(decoded),
    encode: SchemaGetter.transform((name: string) => name),
  }),
)

const Plan = Schema.Struct({ revision: Schema.Int, rooms: Schema.Array(Room) })

type Plan = typeof Plan.Type

const first: Plan = { revision: 1, rooms: ["hall"] }

class Api extends Context.Service<Api, { readonly plan: Ref.Ref<Effect.Effect<Plan, string>> }>()(
  "test/steady/Api",
) {
  static readonly layer = Layer.effect(
    Api,
    Effect.map(Ref.make<Effect.Effect<Plan, string>>(Effect.succeed(first)), (plan) =>
      Api.of({ plan }),
    ),
  )
}

const load = Effect.flatMap(Api, ({ plan }) => Effect.flatten(Ref.get(plan)))

class ByReference extends Query.Tag<ByReference>()("test/steady/ByReference", {
  input: Schema.Void,
  success: Plan,
  failure: Schema.String,
  refetchEvery: "1 second",
  load: () => load,
}) {}

class ByRevision extends Query.Tag<ByRevision>()("test/steady/ByRevision", {
  input: Schema.Void,
  success: Plan,
  failure: Schema.String,
  refetchEvery: "1 second",
  revision: ({ revision }) => revision,
  load: () => load,
}) {}

class Often extends Query.Tag<Often>()("test/steady/Often", {
  input: Schema.Void,
  success: Plan,
  failure: Schema.String,
  refetchEvery: "10 millis",
  load: () => load,
}) {}

const layer = Layer.mergeAll(ByReference.live, ByRevision.live, Often.live).pipe(
  Layer.provideMerge(Api.layer),
  Layer.provideMerge(SecureRandom.layerWebCrypto),
  Layer.provideMerge(State.layer),
)

const willAnswer = (answer: Effect.Effect<Plan, string>) =>
  Effect.flatMap(Api, ({ plan }) => Ref.set(plan, answer))

const willGive = (plan: Plan) => willAnswer(Effect.succeed(plan))

const copied = (plan: Plan): Plan => ({ ...plan, rooms: [...plan.rooms] })

const decodesIn = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.suspend(() => {
    decoded.mockClear()

    return Effect.map(effect, () => decoded.mock.calls.length)
  })

const roomsOf = (handle: Query.Handle<Plan, string>) =>
  Query.shown(handle, {
    loading: { rooms: "loading" },
    failed: (error) => ({ rooms: `failed: ${error}` }),
    stale: ({ rooms }, error) => ({ rooms: `${rooms.join()}, but ${error}` }),
    loaded: ({ rooms }) => ({ rooms: rooms.join() }),
  })

const told = Effect.fnUntraced(function* <A>(reactive: Reactive.Reactive<A>) {
  const times = yield* Ref.make(0)

  yield* Effect.forkScoped(
    Stream.runForEach(reactive.changes, () => Ref.update(times, (count) => count + 1)),
    { startImmediately: true },
  )
  yield* TestClock.adjust("1 millis")

  const before = yield* Ref.get(times)

  return { since: Effect.map(Ref.get(times), (count) => count - before) }
})

const second = TestClock.adjust("1 second")

const threeSeconds = TestClock.adjust("3 seconds")

const shows = (text: string) =>
  Testing.eventually(() => expect(screen.getByLabelText("Rooms").textContent).toBe(text))

describe("a query whose load gives what it gave before", () => {
  it.effect("does not decode the same object again, and tells no reader", () =>
    Effect.gen(function* () {
      const asked = yield* ByReference.ask()
      const shown = roomsOf(asked)
      const before = yield* Query.valueOr(asked, () => first).get
      const shownTimes = yield* told(shown)
      const valueTimes = yield* told(Query.valueOr(asked, () => first))
      const shownBefore = yield* shown.get

      expect(yield* decodesIn(threeSeconds)).toBe(0)
      expect([yield* shownTimes.since, yield* valueTimes.since]).toEqual([0, 0])
      expect(yield* shown.get).toBe(shownBefore)
      expect(yield* Query.valueOr(asked, () => first).get).toBe(before)
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )

  it.effect("counts as loaded again, so it is fresh and no longer waits", () =>
    Effect.gen(function* () {
      const asked = yield* ByReference.ask()

      yield* threeSeconds

      const result = yield* asked.result.get

      expect(AsyncResult.isSuccess(result) ? [result.timestamp, result.waiting] : null).toEqual([
        3000,
        false,
      ])
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )

  it.effect("decodes an equal object that is not the same one, when it has no revision", () =>
    Effect.gen(function* () {
      yield* ByReference.ask()
      yield* willGive(copied(first))
      expect(yield* decodesIn(second)).toBe(1)
      expect(yield* decodesIn(second)).toBe(0)
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )

  it.effect("does not decode one of the same revision, and decodes one of another", () =>
    Effect.gen(function* () {
      const asked = yield* ByRevision.ask()
      const shown = roomsOf(asked)
      const times = yield* told(shown)

      yield* willAnswer(Effect.sync(() => copied(first)))
      expect(yield* decodesIn(threeSeconds)).toBe(0)
      expect(yield* times.since).toBe(0)
      yield* willGive({ revision: 2, rooms: ["hall", "study"] })
      expect(yield* decodesIn(second)).toBe(2)
      expect(yield* times.since).toBe(1)
      expect((yield* shown.get).rooms).toBe("hall,study")
      yield* willGive(first)
      yield* second
      expect((yield* shown.get).rooms).toBe("hall")
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )

  it.effect("puts it back over a patch, though it is the same", () =>
    Effect.gen(function* () {
      const shown = roomsOf(yield* ByRevision.ask())

      yield* ByRevision.patch(undefined, (plan) => ({ ...plan, rooms: ["guessed"] }))
      expect((yield* shown.get).rooms).toBe("guessed")
      yield* second
      expect((yield* shown.get).rooms).toBe("hall")
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )

  it.effect("does not take what came while a patch was shown for what is held", () =>
    Effect.gen(function* () {
      const shown = roomsOf(yield* ByReference.ask())
      const gate = yield* Deferred.make<Plan>()
      const next = { revision: 2, rooms: ["study"] }

      yield* willAnswer(Deferred.await(gate))
      yield* second
      yield* ByReference.patch(undefined, (plan) => ({ ...plan, rooms: ["guessed"] }))
      yield* willGive(next)
      yield* Deferred.succeed(gate, next)
      yield* TestClock.adjust("1 millis")
      expect((yield* shown.get).rooms).toBe("guessed")
      yield* second
      expect((yield* shown.get).rooms).toBe("study")
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )

  it.effect("is no longer failed once it comes again", () =>
    Effect.gen(function* () {
      const shown = roomsOf(yield* ByReference.ask())

      yield* willAnswer(Effect.fail("offline"))
      yield* second
      expect((yield* shown.get).rooms).toBe("hall, but offline")
      yield* willAnswer(Effect.fail("still offline"))
      yield* second
      expect((yield* shown.get).rooms).toBe("hall, but still offline")
      yield* willGive(first)
      expect(yield* decodesIn(second)).toBe(0)
      expect((yield* shown.get).rooms).toBe("hall")
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )

  it.live("gives the same list of pages, until one of them changes", () =>
    Effect.gen(function* () {
      const said = vi.fn((all: ReadonlyArray<Plan>) => all.flatMap(({ rooms }) => rooms).join())
      const Pages = Effect.fn("Pages")(function* () {
        const { pages, loading } = yield* Often.pages({
          first: undefined,
          next: () => Option.none(),
        })

        yield* Effect.forkScoped(
          Stream.runForEach(loading.changes, () => Effect.sync(polled)),
          { startImmediately: true },
        )

        return { rooms: Reactive.map(pages, said) }
      }, Effect.map(PagesView))
      const polled = vi.fn()
      yield* Testing.mount(Pages)
      yield* shows("hall")
      yield* Testing.eventually(() => expect(polled.mock.calls.length).toBeGreaterThan(2))
      said.mockClear()
      polled.mockClear()
      yield* Testing.eventually(() => expect(polled.mock.calls.length).toBeGreaterThan(4))
      expect(said).not.toHaveBeenCalled()
      yield* willGive({ revision: 2, rooms: ["study"] })
      yield* shows("study")
    }).pipe(Effect.provide(layer)),
  )
})
