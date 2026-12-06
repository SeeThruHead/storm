import { describe, expect, it } from "@effect/vitest"
import { Context, Duration, Effect, Exit, Layer, Predicate, Ref, Scope } from "effect"
import { KeyValueStore } from "effect/persistence"
import { vi } from "vitest"
import { Outbox } from "spar"
import * as Testing from "spar/testing"

const signalOf = (options: unknown): AbortSignal =>
  Predicate.hasProperty(options, "signal") && options.signal instanceof AbortSignal
    ? options.signal
    : new AbortController().signal

const inTurn = () => {
  const tails = new Map<string, Promise<void>>()

  return async (name: string, ...rest: ReadonlyArray<unknown>) => {
    const before = tails.get(name) ?? Promise.resolve()
    const turn = Promise.withResolvers<void>()
    const aborted = Promise.withResolvers<"aborted">()
    const hold = rest.at(-1)

    tails.set(
      name,
      before.then(() => turn.promise),
    )
    signalOf(rest[0]).addEventListener("abort", () => aborted.resolve("aborted"))

    const first = await Promise.race([before.then(() => "granted"), aborted.promise])

    if (first === "aborted") {
      turn.resolve()

      throw new Error("AbortError")
    }

    const result = Predicate.isFunction(hold) ? await hold(null) : undefined

    turn.resolve()

    return result
  }
}

const withLocks = (request: ReturnType<typeof inTurn>) =>
  Effect.acquireRelease(
    Effect.sync(() =>
      vi.spyOn(navigator, "locks", "get").mockReturnValue({
        query: () => Promise.resolve({}),
        request,
      }),
    ),
    (spy) => Effect.sync(() => spy.mockRestore()),
  )

const entry = (channel: string, key: string): Outbox.Entry => ({
  key,
  channel,
  payload: {},
  seq: 1,
})

const inBrowser = Effect.gen(function* () {
  const context = yield* Layer.build(
    Outbox.Outbox.layer.pipe(
      Layer.provide(Outbox.layerBrowser),
      Layer.provide(KeyValueStore.layerMemory),
    ),
  )

  return Context.get(context, Outbox.Outbox)
})

const recorder = Effect.map(Ref.make<ReadonlyArray<string>>([]), (sent) => ({
  sent,
  send:
    (as: string) =>
    ({ key }: Outbox.Entry) =>
      Ref.update(sent, (all) => [...all, `${key} by ${as}`]),
}))

const sentIs = (sent: Ref.Ref<ReadonlyArray<string>>, ...expected: ReadonlyArray<string>) =>
  Testing.eventually(() => expect(Ref.getUnsafe(sent)).toEqual(expected))

describe("the channels of a tab", () => {
  it.live("all send, each with its own turn", () =>
    Effect.gen(function* () {
      yield* withLocks(inTurn())

      const outbox = yield* inBrowser
      const { sent, send } = yield* recorder

      yield* outbox.register("changes", send("changes"))
      yield* outbox.register("rooms", send("rooms"))
      yield* outbox.persist(entry("rooms", "one"))
      yield* sentIs(sent, "one by rooms")
      yield* outbox.persist(entry("changes", "two"))
      yield* sentIs(sent, "one by rooms", "two by changes")
      expect(yield* outbox.pending.get).toBe(0)
    }),
  )

  it.live("of one name send one at a time, and the next takes over from one that leaves", () =>
    Effect.gen(function* () {
      yield* withLocks(inTurn())

      const outbox = yield* inBrowser
      const { sent, send } = yield* recorder
      const first = yield* Scope.make()

      yield* outbox.register("rooms", send("first")).pipe(Scope.provide(first))
      yield* outbox.register("rooms", send("second"))
      yield* outbox.persist(entry("rooms", "one"))
      yield* sentIs(sent, "one by first")
      yield* Scope.close(first, Exit.void)
      yield* outbox.persist(entry("rooms", "two"))
      yield* sentIs(sent, "one by first", "two by second")
    }),
  )

  it.live("that are still waiting for their turn leave at once, and give up their place", () =>
    Effect.gen(function* () {
      const request = vi.fn(inTurn())

      yield* withLocks(request)

      const outbox = yield* inBrowser
      const { sent, send } = yield* recorder
      const first = yield* Scope.make()
      const waiting = yield* Scope.make()

      yield* outbox.register("rooms", send("first")).pipe(Scope.provide(first))
      yield* outbox.register("rooms", send("waiting")).pipe(Scope.provide(waiting))
      yield* Effect.sleep("10 millis")

      const closed = yield* Effect.timeoutOption(
        Scope.close(waiting, Exit.void),
        Duration.seconds(1),
      )

      expect(closed._tag).toBe("Some")
      expect(request.mock.calls.map(([, options]) => signalOf(options).aborted)).toEqual([
        false,
        true,
      ])
      yield* Scope.close(first, Exit.void)
      yield* outbox.register("rooms", send("last"))
      yield* outbox.persist(entry("rooms", "one"))
      yield* sentIs(sent, "one by last")
    }),
  )

  it.live("do not take a turn they gave up waiting for", () =>
    Effect.gen(function* () {
      yield* withLocks(inTurn())

      const environment = yield* Outbox.Environment
      const waiting = yield* Scope.make()

      yield* environment.ownership("rooms")

      const turn = yield* environment
        .ownership("rooms")
        .pipe(Scope.provide(waiting), Effect.forkChild({ startImmediately: true }))

      yield* Scope.close(waiting, Exit.void)
      yield* Effect.sleep("20 millis")

      expect(turn.pollUnsafe()).toBeUndefined()
    }).pipe(Effect.provide(Outbox.layerBrowser)),
  )

  it.live("look again when what another tab saved can be read, though it was told before", () =>
    Effect.gen(function* () {
      yield* withLocks(inTurn())

      const stored = yield* KeyValueStore.KeyValueStore
      const context = yield* Layer.build(
        Outbox.Outbox.layer.pipe(
          Layer.provide(Outbox.layerBrowser),
          Layer.provide(Layer.succeed(KeyValueStore.KeyValueStore, stored)),
        ),
      )
      const outbox = Context.get(context, Outbox.Outbox)
      const { sent, send } = yield* recorder

      yield* outbox.register("rooms", send("rooms"))
      yield* Effect.sleep("30 millis")
      yield* stored.set(
        "spar/outbox/one",
        JSON.stringify({ channel: "rooms", payload: {}, seq: 1 }),
      )
      yield* Effect.sync(() => window.dispatchEvent(new StorageEvent("storage", { key: "other" })))
      yield* Effect.sleep("30 millis")
      expect(Ref.getUnsafe(sent)).toEqual([])
      yield* Effect.sync(() =>
        window.dispatchEvent(new StorageEvent("storage", { key: "spar/outbox/one" })),
      )
      yield* sentIs(sent, "one by rooms")
    }).pipe(Effect.provide(KeyValueStore.layerMemory)),
  )

  it.live("stop listening to other tabs when the app stops", () =>
    Effect.gen(function* () {
      const spies = yield* Effect.acquireRelease(
        Effect.sync(() => ({
          closed: vi.spyOn(BroadcastChannel.prototype, "close"),
          told: vi.spyOn(BroadcastChannel.prototype, "removeEventListener"),
          stored: vi.spyOn(window, "removeEventListener"),
        })),
        ({ closed, told, stored }) =>
          Effect.sync(() => [closed, told, stored].forEach((spy) => spy.mockRestore())),
      )

      yield* Effect.scoped(inBrowser)

      expect(spies.closed.mock.contexts).toEqual([expect.objectContaining({ name: "spar/outbox" })])
      expect(spies.told).toHaveBeenCalledWith("message", expect.any(Function))
      expect(spies.stored).toHaveBeenCalledWith("storage", expect.any(Function))
    }),
  )

  it.live("send when the browser refuses them a turn, as in one that has none to give", () =>
    Effect.gen(function* () {
      yield* withLocks(() => Promise.reject(new Error("SecurityError")))

      const outbox = yield* inBrowser
      const { sent, send } = yield* recorder

      yield* outbox.register("rooms", send("rooms"))
      yield* outbox.persist(entry("rooms", "one"))
      yield* sentIs(sent, "one by rooms")
    }),
  )
})
