import { describe, expect, it, vi } from "@effect/vitest"
import { Context, Effect, Layer, Ref, Schema, Stream, SubscriptionRef } from "effect"
import { SecureRandom } from "effect/crypto"
import { TestClock } from "effect/testing"
import { Events, Query, Reactive, State } from "spar"

class Answers extends Context.Service<
  Answers,
  {
    readonly asked: Ref.Ref<number>
    readonly next: Ref.Ref<Effect.Effect<string, string>>
  }
>()("test/queryPolling/Answers") {
  static readonly layer = Layer.effect(
    Answers,
    Effect.gen(function* () {
      return Answers.of({
        asked: yield* Ref.make(0),
        next: yield* Ref.make<Effect.Effect<string, string>>(Effect.succeed("running")),
      })
    }),
  )
}

const answered = Effect.flatMap(Answers, ({ asked, next }) =>
  Effect.andThen(
    Ref.update(asked, (count) => count + 1),
    Effect.flatten(Ref.get(next)),
  ),
)

class Job extends Query.Tag<Job>()("test/queryPolling/Job", {
  input: Schema.String,
  success: Schema.String,
  failure: Schema.String,
  staleAfter: "1 minute",
  refetchEvery: "1 second",
  refetchWhile: (status) => status === "running",
  load: () => answered,
}) {}

const layer = Job.live.pipe(
  Layer.provideMerge(Answers.layer),
  Layer.provideMerge(SecureRandom.layerWebCrypto),
  Layer.provideMerge(State.layer),
)

const asked = Effect.flatMap(Answers, (answers) => Ref.get(answers.asked))

const willAnswer = (answer: Effect.Effect<string, string>) =>
  Effect.flatMap(Answers, (answers) => Ref.set(answers.next, answer))

const rowsOf = (handle: Query.Handle<string, string>) =>
  Query.shown(handle, {
    loading: "loading",
    failed: (error) => `failed: ${error}`,
    stale: (value, error) => `${value}, but ${error}`,
    loaded: (value) => value,
  })

const plainly = (handle: Query.Handle<string, string>) =>
  Query.shown(handle, {
    loading: "loading",
    failed: (error) => `failed: ${error}`,
    loaded: (value) => value,
  })

describe("a query that polls while its value says so", () => {
  it.effect("asks again while it is running, and no more once it is done", () =>
    Effect.gen(function* () {
      const job = yield* Job.ask("a")

      yield* TestClock.adjust("2 seconds")
      expect(yield* asked).toBe(3)

      yield* willAnswer(Effect.succeed("done"))
      yield* TestClock.adjust("1 second")
      expect([yield* asked, yield* rowsOf(job).get]).toEqual([4, "done"])

      yield* TestClock.adjust("10 seconds")
      expect(yield* asked).toBe(4)
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )

  it.effect("starts again when something else loads a value that is running", () =>
    Effect.gen(function* () {
      yield* willAnswer(Effect.succeed("done"))

      const job = yield* Job.ask("a")

      yield* TestClock.adjust("5 seconds")
      expect(yield* asked).toBe(1)

      yield* willAnswer(Effect.succeed("running"))
      yield* job.refetch
      yield* TestClock.adjust("3 seconds")
      expect(yield* asked).toBe(5)
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )

  it.effect("keeps asking while nothing has loaded yet", () =>
    Effect.gen(function* () {
      yield* willAnswer(Effect.fail("offline"))

      const job = yield* Job.ask("a")

      yield* TestClock.adjust("2 seconds")
      expect([yield* asked, yield* rowsOf(job).get]).toEqual([3, "failed: offline"])
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )
})

describe("a query where there is no page", () => {
  it.effect("loads and polls, as if the page were always shown and online", () =>
    Effect.gen(function* () {
      yield* Effect.acquireRelease(
        Effect.sync(() =>
          ["document", "window", "navigator"].forEach((name) => vi.stubGlobal(name, undefined)),
        ),
        () => Effect.sync(() => vi.unstubAllGlobals()),
      )

      const job = yield* Job.ask("a")

      yield* TestClock.adjust("1 second")
      expect([yield* asked, yield* rowsOf(job).get]).toEqual([2, "running"])
      expect(yield* Stream.runCollect(Events.fromWindow("resize"))).toEqual([])
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )
})

describe("showing a query whose later load failed", () => {
  it.effect("keeps the value, with the error, where stale says how", () =>
    Effect.gen(function* () {
      const job = yield* Job.ask("a")

      yield* TestClock.adjust("0 seconds")
      yield* willAnswer(Effect.fail("offline"))
      yield* TestClock.adjust("1 second")
      expect([yield* rowsOf(job).get, yield* plainly(job).get]).toEqual([
        "running, but offline",
        "failed: offline",
      ])

      yield* willAnswer(Effect.succeed("done"))
      yield* TestClock.adjust("1 second")
      expect(yield* rowsOf(job).get).toBe("done")
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )

  it.effect("never passes off what another input loaded as this one's", () =>
    Effect.gen(function* () {
      const input = yield* SubscriptionRef.make("a")
      const job = yield* Job.ask(Reactive.fromRef(input))
      const rows = rowsOf(job)

      yield* Effect.forkScoped(Stream.runDrain(rows.changes))
      yield* TestClock.adjust("0 seconds")
      expect(yield* rows.get).toBe("running")

      yield* willAnswer(Effect.fail("offline"))
      yield* SubscriptionRef.set(input, "b")
      yield* TestClock.adjust("0 seconds")
      expect(yield* rows.get).toBe("failed: offline")
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )

  it.effect("is still the failure when nothing had loaded", () =>
    Effect.gen(function* () {
      yield* willAnswer(Effect.fail("offline"))

      const job = yield* Job.ask("a")

      yield* TestClock.adjust("0 seconds")
      expect(yield* rowsOf(job).get).toBe("failed: offline")
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )
})
