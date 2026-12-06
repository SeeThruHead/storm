import {
  Cause,
  Context,
  Duration,
  Effect,
  Function,
  Layer,
  Option,
  Ref,
  Schedule,
  Schema,
  Stream,
  Struct,
  SubscriptionRef,
  Tracer,
} from "effect"
import type { Scope } from "effect"
import { SecureRandom } from "effect/crypto"
import { KeyValueStore } from "effect/persistence"
import * as Events from "./render/Events.ts"
import { newIn } from "./internal/givenUp.ts"
import { events, on } from "./render/build/listen.ts"
import { fromRef, succeed } from "./render/build/reactive.ts"
import type { Reactive } from "./render/build/reactive.ts"

const Trace = Schema.Struct({ traceId: Schema.String, spanId: Schema.String })

const Stored = Schema.Struct({
  channel: Schema.String,
  payload: Schema.Json,
  seq: Schema.Int,
  trace: Schema.optional(Trace),
})

const Buried = Schema.Struct({ ...Stored.fields, reason: Schema.String })

export type Entry = {
  readonly key: string
  readonly channel: string
  readonly payload: Schema.Json
  readonly seq: number
  readonly trace?: typeof Trace.Type | undefined
}

const causedBy = (entry: Entry) =>
  Option.match(Option.fromNullishOr(entry.trace), {
    onNone: () => ({}),
    onSome: (trace) => ({ parent: Tracer.externalSpan({ ...trace, sampled: true }) }),
  })

export type Dead = Entry & { readonly reason: string }

export type Options = {
  readonly maxAttempts: number
  readonly attemptTimeout: Duration.Input
}

export type Environment = {
  readonly online: Reactive<boolean>
  readonly ownership: (channel: string) => Effect.Effect<void, never, Scope.Scope>
  readonly announce: Effect.Effect<void>
  readonly announced: Stream.Stream<void>
}

const alone: Environment = {
  online: succeed(true),
  ownership: () => Effect.void,
  announce: Effect.void,
  announced: Stream.empty,
}

export const Environment = Context.Reference<Environment>("spar/Outbox/Environment", {
  defaultValue: () => alone,
})

const defaults: Options = { maxAttempts: 8, attemptTimeout: "10 seconds" }

const sharedName = "spar/outbox"

const retryPolicy = Schedule.exponential("250 millis").pipe(
  Schedule.modifyDelay((metadata) =>
    Effect.succeed(Duration.min(metadata.duration, Duration.seconds(5))),
  ),
)

const bySeq = <A extends Entry>(entries: ReadonlyArray<A>): ReadonlyArray<A> =>
  entries.toSorted((left, right) => left.seq - right.seq)

const untilOnline = (online: Reactive<boolean>): Effect.Effect<void> =>
  Effect.flatMap(online.get, (connected) =>
    connected
      ? Effect.void
      : Effect.asVoid(Stream.runHead(Stream.filter(online.changes, Function.identity))),
  )

const make = Effect.fnUntraced(function* (options: Options) {
  const keyValueStore = yield* KeyValueStore.KeyValueStore
  const environment = yield* Environment
  const waiting = KeyValueStore.toSchemaStore(
    KeyValueStore.prefix(keyValueStore, "spar/outbox/"),
    Stored,
  )
  const buried = KeyValueStore.toSchemaStore(
    KeyValueStore.prefix(keyValueStore, "spar/outbox-dead/"),
    Buried,
  )

  const setAsideUnreadable = Effect.fnUntraced(function* (key: string) {
    const raw = yield* keyValueStore.get(`spar/outbox/${key}`)

    yield* buried.set(key, {
      channel: "unreadable",
      payload: `${raw}`,
      seq: 0,
      reason: "What was saved for this item could not be read, so it was not sent.",
    })
    yield* waiting.remove(key)

    return Option.none<Entry>()
  })

  const stored = Effect.fnUntraced(function* () {
    const keys = yield* waiting.keys
    const found = yield* Effect.forEach(keys, (key) =>
      waiting.get(key).pipe(
        Effect.map(Option.map((entry): Entry => ({ key, ...entry }))),
        Effect.catchTag("SchemaError", () => setAsideUnreadable(key)),
      ),
    )

    return bySeq(found.flatMap(Option.toArray))
  }, Effect.orDie)

  const graveyard = Effect.fnUntraced(function* () {
    const keys = yield* buried.keys
    const found = yield* Effect.forEach(keys, (key) =>
      Effect.map(
        buried.get(key),
        Option.map((entry): Dead => ({ key, ...entry })),
      ),
    )

    return bySeq(found.flatMap(Option.toArray))
  }, Effect.orDie)

  const waitingAtStart = yield* stored()
  const deadAtStart = yield* graveyard()
  const wake = yield* SubscriptionRef.make(0)
  const pending = yield* SubscriptionRef.make(waitingAtStart.length)
  const dead = yield* SubscriptionRef.make(deadAtStart)

  const recount = Effect.gen(function* () {
    const entries = yield* stored()
    const lost = yield* graveyard()

    yield* SubscriptionRef.set(pending, entries.length)
    yield* SubscriptionRef.set(dead, lost)
  })

  const wakeWorkers = Effect.andThen(
    recount,
    SubscriptionRef.update(wake, (count) => count + 1),
  )

  const changed = Effect.andThen(recount, environment.announce)

  const added = Effect.andThen(wakeWorkers, environment.announce)

  yield* Effect.forkScoped(
    Stream.runForEach(environment.announced, () => wakeWorkers),
    { startImmediately: true },
  )

  const persist = Effect.fn("Outbox.persist")(function* ({ key, ...entry }: Entry) {
    const span = yield* Effect.currentSpan

    yield* waiting.set(key, { ...entry, trace: { traceId: span.traceId, spanId: span.spanId } })
    yield* added
  }, Effect.orDie)

  const persisted = Effect.fn("Outbox.persisted")(function* (channel: string) {
    const entries = yield* stored()

    return entries.filter((entry) => entry.channel === channel)
  })

  const confirm = Effect.fn("Outbox.confirm")(function* (key: string) {
    yield* waiting.remove(key)
    yield* changed
  }, Effect.orDie)

  const bury = Effect.fn("Outbox.bury")(function* ({ key, ...entry }: Entry, reason: string) {
    yield* buried.set(key, { ...entry, reason })
    yield* waiting.remove(key)
    yield* changed
  }, Effect.orDie)

  const deliver = <E, R>(
    entry: Entry,
    send: (entry: Entry) => Effect.Effect<void, E, R>,
  ): Effect.Effect<void, never, R> =>
    Effect.andThen(untilOnline(environment.online), send(entry)).pipe(
      Effect.timeout(options.attemptTimeout),
      Effect.retry({ schedule: retryPolicy, times: options.maxAttempts - 1 }),
      Effect.matchCauseEffect({
        onSuccess: () => confirm(entry.key),
        onFailure: (cause) => bury(entry, Cause.pretty(cause)),
      }),
      Effect.withSpan("Outbox.deliver", {
        attributes: {
          "outbox.key": entry.key,
          "outbox.channel": entry.channel,
          "spar.background": "outbox",
        },
        ...causedBy(entry),
      }),
    )

  const register = <E, R>(
    channel: string,
    send: (entry: Entry) => Effect.Effect<void, E, R>,
  ): Effect.Effect<void, never, R | Scope.Scope> =>
    Effect.asVoid(
      Effect.forkScoped(
        Effect.andThen(
          environment.ownership(channel),
          Stream.runForEach(SubscriptionRef.changes(wake), () =>
            Effect.flatMap(persisted(channel), (entries) =>
              Effect.forEach(entries, (entry) => deliver(entry, send), { discard: true }),
            ),
          ),
        ),
        { startImmediately: true },
      ),
    )

  const retry = Effect.fn("Outbox.retry")(function* (key: string) {
    const found = yield* buried.get(key)

    yield* Effect.forEach(Option.toArray(found), (entry) =>
      waiting.set(key, Struct.omit(entry, ["reason"])),
    )
    yield* buried.remove(key)
    yield* added
  }, Effect.orDie)

  const discard = Effect.fn("Outbox.discard")(function* (key: string) {
    yield* buried.remove(key)
    yield* changed
  }, Effect.orDie)

  return {
    persist,
    register,
    persisted,
    retry,
    discard,
    pending: fromRef(pending),
    dead: fromRef(dead),
  }
})

export class Outbox extends Context.Service<
  Outbox,
  {
    readonly persist: (entry: Entry) => Effect.Effect<void>
    readonly register: <E, R>(
      channel: string,
      send: (entry: Entry) => Effect.Effect<void, E, R>,
    ) => Effect.Effect<void, never, R | Scope.Scope>
    readonly persisted: (channel: string) => Effect.Effect<ReadonlyArray<Entry>>
    readonly retry: (key: string) => Effect.Effect<void>
    readonly discard: (key: string) => Effect.Effect<void>
    readonly pending: Reactive<number>
    readonly dead: Reactive<ReadonlyArray<Dead>>
  }
>()("spar/Outbox") {
  static readonly layerWith = (options: Options) => Layer.effect(Outbox, make(options))

  static readonly layer = Outbox.layerWith(defaults)
}

const lastSeq = (entries: ReadonlyArray<Entry>): number =>
  entries.reduce((most, entry) => Math.max(most, entry.seq), 0)

export const channel = Effect.fnUntraced(function* <A, I, E, R>(
  name: string,
  schema: Schema.Codec<A, I>,
  send: (payload: A, idempotencyKey: string) => Effect.Effect<void, E, R>,
): Effect.fn.Return<
  (payload: A) => Effect.Effect<void>,
  never,
  Outbox | SecureRandom.SecureRandom | R | Scope.Scope
> {
  const outbox = yield* Outbox
  const random = yield* SecureRandom.SecureRandom
  const codec = Schema.toCodecJson(schema)
  const decode = Schema.decodeUnknownEffect(codec)
  const encode = Schema.encodeEffect(codec)

  const waiting = yield* outbox.persisted(name)
  const next = yield* Ref.make(lastSeq(waiting))

  yield* outbox.register(name, (entry) =>
    Effect.flatMap(Effect.orDie(decode(entry.payload)), (payload) => send(payload, entry.key)),
  )

  return Effect.fnUntraced(function* (payload: A) {
    const json = yield* Effect.orDie(encode(payload))
    const seq = yield* Ref.updateAndGet(next, (last) => last + 1)
    const key = yield* random.uuidV7()

    yield* outbox.persist({ key, channel: name, payload: json, seq })
  })
})

export const givenUp = (name: string): Stream.Stream<void, never, Outbox> =>
  Stream.unwrap(
    Effect.map(Effect.service(Outbox), (outbox) =>
      outbox.dead.changes.pipe(
        Stream.mapAccum(
          (): ReadonlySet<string> => new Set(),
          (seen, now: ReadonlyArray<Dead>) => newIn(seen, now, name),
        ),
        Stream.map(Function.constVoid),
      ),
    ),
  )

const granted = (locks: LockManager, name: string, { abort, held }: Holding): Effect.Effect<void> =>
  Effect.callback<void>((resume) => {
    const owned = (): void => resume(Effect.void)
    const refused = (): void => {
      if (!abort.signal.aborted) owned()
    }

    locks
      .request(name, { signal: abort.signal }, () => {
        owned()

        return held.promise
      })
      .catch(refused)
  })

type Holding = {
  readonly abort: AbortController
  readonly held: PromiseWithResolvers<void>
}

const holding: Effect.Effect<Holding, never, Scope.Scope> = Effect.acquireRelease(
  Effect.sync(() => ({ abort: new AbortController(), held: Promise.withResolvers<void>() })),
  ({ abort, held }) =>
    Effect.sync(() => {
      abort.abort()
      held.resolve()
    }),
)

const holdLock = (locks: LockManager, name: string): Effect.Effect<void, never, Scope.Scope> =>
  Effect.flatMap(holding, (lock) => granted(locks, name, lock))

const ownTheSending = (name: string): Effect.Effect<void, never, Scope.Scope> =>
  Effect.suspend(() =>
    Effect.forEach(
      Option.toArray(Option.fromNullishOr(navigator.locks)),
      (locks) => holdLock(locks, `${sharedName}/${name}`),
      { discard: true },
    ),
  )

const tells = (event: Event): boolean =>
  event.type === "message" || String(Reflect.get(event, "key")).includes(sharedName)

const told = (peers: BroadcastChannel): Stream.Stream<void> =>
  Stream.suspend(() => {
    const message = on(peers, "message")
    const storage = on(window, "storage")
    const source = {
      add: (listener: (event: Event) => void) => {
        message.add(listener)
        storage.add(listener)
      },
      remove: (listener: (event: Event) => void) => {
        message.remove(listener)
        storage.remove(listener)
      },
    }

    return events(source, tells).pipe(
      Stream.filter(Function.identity),
      Stream.map(Function.constVoid),
    )
  })

export const layerBrowser = Layer.effect(
  Environment,
  Effect.gen(function* () {
    const online = yield* Events.online
    const peers = yield* Effect.acquireRelease(
      Effect.sync(() => new BroadcastChannel(sharedName)),
      (opened) => Effect.sync(() => opened.close()),
    )

    return {
      online,
      ownership: ownTheSending,
      announce: Effect.sync(() => peers.postMessage("changed")),
      announced: told(peers),
    }
  }),
)
