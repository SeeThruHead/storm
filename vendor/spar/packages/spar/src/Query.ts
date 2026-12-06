import {
  Clock,
  Context,
  Duration,
  Effect,
  FiberMap,
  Formatter,
  Layer,
  Array,
  Option,
  Predicate,
  Record,
  Schedule,
  Schema,
  Scope,
  Stream,
  Tracer,
} from "effect"
import type { SecureRandom } from "effect/crypto"
import { AsyncResult } from "effect/reactivity"
import * as Outbox from "./Outbox.ts"
import { sourceOf, sourced } from "./render/build/inspect.ts"
import { resultOf } from "./internal/queryResult.ts"
import { noticed } from "./render/build/notice.ts"
import { OnServer } from "./render/build/server.ts"
import { Adopters, Expected } from "./internal/pieces.ts"
import * as Cell from "./render/build/cell.ts"
import {
  fromCell,
  fromStream,
  isReactive,
  map,
  observed,
  succeed,
  zip,
} from "./render/build/reactive.ts"
import type { Reactive } from "./render/build/reactive.ts"
import * as Events from "./render/Events.ts"
import * as Store from "./internal/store.ts"
import * as Timeline from "./render/Timeline.ts"
import * as UiState from "./UiState.ts"
import type { Mountable } from "./render/View.ts"
import { within } from "./internal/within.ts"

export type Entry<A, E> = {
  readonly status: "loading" | "loaded" | "failed"
  readonly value: A | null
  readonly error: E | null
  readonly loadedAt: number | null
  readonly request: number
  readonly input: Schema.Json
  readonly traceId: string
  readonly spanId: string
  readonly unusedSince: number | null
  readonly guessed?: boolean
  readonly outdated?: boolean
}

const answeredWith = <A, E>(held: Entry<A, E>, value: A | null, at: number): Entry<A, E> =>
  held.guessed === true
    ? { ...held, status: "loaded", error: null, loadedAt: null, guessed: false }
    : { ...held, status: "loaded", value, error: null, loadedAt: at }

const guessedOver = <A, E>(held: Entry<A, E>, value: A): Entry<A, E> =>
  held.status === "loading" ? { ...held, value, guessed: true } : { ...held, value }

export type State<A, E> = {
  readonly entries: Readonly<Record<string, Entry<A, E>>>
  readonly ahead?: ReadonlyArray<string>
}

export type Input<I> = [I] extends [void] ? void : I | Reactive<I> | Reactive<Option.Option<I>>

export type Handle<A, E> = {
  readonly result: Reactive<AsyncResult.AsyncResult<A, E>>
  readonly refetch: Effect.Effect<void>
}

export type SPAR_UNHANDLED_FAILURE<E> = {
  readonly "this query can fail, so read it with Query.shown or Query.valueOr, not Query.valueOf": E
}

export type NeverFails<A, E> = [E] extends [never] ? Handle<A, E> : SPAR_UNHANDLED_FAILURE<E>

export const valueOf = <A, E>(handle: Handle<A, E> & NeverFails<A, E>): Reactive<A | null> =>
  map(handle.result, (result) => Option.getOrNull(AsyncResult.value(result)))

export const valueOr = <A, E>(
  handle: Handle<A, E>,
  onFailure: (error: E) => A,
): Reactive<A | null> =>
  map(handle.result, (result) =>
    Option.getOrNull(
      Option.orElse(Option.map(AsyncResult.error(result), onFailure), () =>
        AsyncResult.value(result),
      ),
    ),
  )

const sameHeld = <A>(one: Option.Option<A>, other: Option.Option<A>): boolean => {
  if (one._tag !== other._tag) return false

  return Object.is(Option.getOrUndefined(one), Option.getOrUndefined(other))
}

const sameAnswer = <A, E>(
  one: AsyncResult.AsyncResult<A, E>,
  other: AsyncResult.AsyncResult<A, E>,
): boolean => {
  if (!sameHeld(AsyncResult.value(one), AsyncResult.value(other))) return false

  return sameHeld(AsyncResult.error(one), AsyncResult.error(other))
}

const sameItems = <A>(one: ReadonlyArray<A>, other: ReadonlyArray<A>): boolean =>
  one.length === other.length && one.every((item, index) => Object.is(item, other[index]))

const steady = <A, B>(
  isSame: (one: A, other: A) => boolean,
  say: (value: A) => B,
): ((value: A) => B) => {
  type Said = { readonly value: A; readonly words: B }
  const last = Cell.make<Option.Option<Said>>(Option.none())

  return (value) => {
    const said = Option.getOrElse(
      Option.filter(last.read(), (before) => isSame(before.value, value)),
      () => ({ value, words: say(value) }),
    )

    last.write(Option.some(said))

    return said.words
  }
}

export const shown = <A, E, B>(
  handle: Handle<A, E>,
  cases: {
    readonly loading: B
    readonly failed: (error: E) => B
    readonly stale?: (value: A, error: E) => B
    readonly loaded: (value: A) => B
  },
): Reactive<B> => {
  const said = steady(sameAnswer<A, E>, (result) =>
    Option.match(AsyncResult.error(result), {
      onSome: (error) =>
        Option.getOrElse(
          Option.zipWith(
            AsyncResult.value(result),
            Option.fromUndefinedOr(cases.stale),
            (value, stale) => stale(value, error),
          ),
          () => cases.failed(error),
        ),
      onNone: () =>
        Option.match(AsyncResult.value(result), {
          onSome: cases.loaded,
          onNone: () => cases.loading,
        }),
    }),
  )

  return map(handle.result, said)
}

type Asked = { readonly key: string; readonly input: Schema.Json }

type Loading = { readonly store: object; readonly name: string }

const LoadsAround = Context.Reference<ReadonlyArray<Loading>>("spar/internal/LoadsAround", {
  defaultValue: () => [],
})

const pathOf = (around: ReadonlyArray<Loading>): string =>
  around.map(({ name }) => name).join(" > ")

const isFresh = <A, E>(entry: Entry<A, E>, now: number, staleAfter: number): boolean => {
  if (entry.status === "loading") return true
  if (entry.status !== "loaded" || entry.loadedAt === null) return false

  return now - entry.loadedAt <= staleAfter
}

const stands = <A, E>(
  entry: Entry<A, E>,
  now: number,
  staleAfter: number,
  onServer: boolean,
): boolean => onServer || isFresh(entry, now, staleAfter)

const defaultStaleAfter: Duration.Input = "500 millis"

export type Spoken = Exclude<Duration.Input, number | bigint>

const untraced = { traceId: "", spanId: "" }

const withAhead = (keys: ReadonlyArray<string>): { readonly ahead?: ReadonlyArray<string> } =>
  keys.length === 0 ? {} : { ahead: [...new Set(keys)] }

const aheadOf = (state: { readonly ahead?: ReadonlyArray<string> }): ReadonlyArray<string> =>
  state.ahead ?? []

const loadedAhead = <A, E>(state: State<A, E>, key: string, onServer: boolean): boolean => {
  if (onServer) return false
  if (!aheadOf(state).includes(key)) return false

  return state.entries[key]?.status === "loaded"
}

const oldestUnused = <A, E>(state: State<A, E>): ReadonlyArray<readonly [string, number]> =>
  Record.toEntries(state.entries)
    .flatMap(([name, held]) =>
      held.unusedSince === null ? [] : [[name, held.unusedSince] as const],
    )
    .toSorted(([, left], [, right]) => left - right)

const isBack = <A, E>(users: number, entry: Entry<A, E> | undefined): boolean => {
  if (users !== 1) return false

  return Predicate.isNotNullish(entry?.unusedSince)
}

type Users = Cell.Cell<ReadonlyMap<string, number>>

const usersBy = new WeakMap<object, Users>()

const usersOf = (store: object): Users => {
  const known = usersBy.get(store)
  if (known !== undefined) return known

  const made: Users = Cell.make<ReadonlyMap<string, number>>(new Map())

  usersBy.set(store, made)

  return made
}

const counted = (users: Users, name: string, by: number): number => {
  const next = (users.read().get(name) ?? 0) + by

  users.write(new Map([...users.read(), [name, next]]))

  return next
}

const outdated = <A, E>(held: Entry<A, E>): Entry<A, E> =>
  held.status === "loading"
    ? { ...held, loadedAt: null, outdated: true }
    : { ...held, loadedAt: null }

const askedAgain = <A, E>(held: Entry<A, E>): Entry<A, E> => {
  if (held.outdated !== true) return held
  if (held.unusedSince !== null) return { ...held, loadedAt: null, outdated: false }

  return {
    ...held,
    status: "loading",
    loadedAt: null,
    request: held.request + 1,
    outdated: false,
    guessed: false,
  }
}

const isLoading = <A, E>(held: Entry<A, E> | undefined, request: number): boolean =>
  held?.status === "loading" && held.request === request

const answered = <A, E>(
  state: State<A, E>,
  answer: { readonly key: string; readonly request: number },
  change: (before: Entry<A, E>) => Entry<A, E>,
): State<A, E> =>
  state.entries[answer.key]?.request === answer.request
    ? settled(state, answer.key, (held) => askedAgain(change(held)))
    : state

const settled = <A, E>(
  state: State<A, E>,
  key: string,
  change: (before: Entry<A, E>) => Entry<A, E>,
): State<A, E> => ({
  ...state,
  entries: Record.map(state.entries, (entry, name) => (name === key ? change(entry) : entry)),
})

const linksTo = (entry: { readonly traceId: string; readonly spanId: string }) =>
  entry.traceId === ""
    ? []
    : [
        {
          span: Tracer.externalSpan({
            traceId: entry.traceId,
            spanId: entry.spanId,
            sampled: true,
          }),
          attributes: {},
        },
      ]

const keyOf = (asked: Option.Option<Asked>): string | null =>
  Option.getOrNull(Option.map(asked, (target) => target.key))

const sameKey = (one: Option.Option<Asked>, other: Option.Option<Asked>): boolean =>
  keyOf(one) === keyOf(other)

const returning = (present: Reactive<boolean>): Stream.Stream<boolean> =>
  Stream.filter(
    Stream.drop(Stream.changes(Stream.concat(Stream.fromEffect(present.get), present.changes)), 1),
    (now) => now,
  )

const optional = <I>(given: I | Option.Option<I>): Option.Option<I> =>
  Option.isOption(given) ? given : Option.some(given)

const optionalOf = (given: unknown): Reactive<Option.Option<unknown>> =>
  isReactive(given) ? map(given, optional) : succeed(Option.some(given))

const forkedIn = <A, E>(
  fibers: FiberMap.FiberMap<string>,
  key: string,
  effect: Effect.Effect<A, E>,
): Effect.Effect<void> => Effect.asVoid(Effect.exit(FiberMap.run(fibers, key, effect)))

export const Tag =
  <Self>() =>
  <const Key extends string, I, A, E, R = never>(
    key: Key,
    options: {
      readonly input: Schema.Codec<I, unknown>
      readonly success: Schema.Codec<A, unknown>
      readonly failure: Schema.Codec<E, unknown>
      readonly load: (input: I) => Effect.Effect<A, E, R>
      readonly staleAfter?: Duration.Input
      readonly retry?: Schedule.Schedule<unknown, E>
      readonly dropAfter?: Duration.Input
      readonly keepAtMost?: number
      readonly revision?: (value: A) => string | number
      readonly refetchEvery?: Spoken
      readonly refetchWhile?: (value: A) => boolean
      readonly debounce?: Spoken
    },
  ) => {
    const dropAfter = Duration.fromInputUnsafe(options.dropAfter ?? "5 minutes")
    const refetchEvery = Option.map(Option.fromUndefinedOr(options.refetchEvery), (every) =>
      Duration.fromInputUnsafe(every),
    )
    const debounce = Option.map(Option.fromUndefinedOr(options.debounce), (quiet) =>
      Duration.fromInputUnsafe(quiet),
    )
    const keepAtMost = options.keepAtMost ?? 100
    const staleAfter = Duration.toMillis(
      Duration.fromInputUnsafe(options.staleAfter ?? defaultStaleAfter),
    )
    const inputJson = Schema.toCodecJson(options.input)
    const entry: Schema.Codec<Entry<A, E>, unknown> = Schema.Struct({
      status: Schema.Literals(["loading", "loaded", "failed"]),
      value: Schema.NullOr(options.success),
      error: Schema.NullOr(options.failure),
      loadedAt: Schema.NullOr(Schema.Finite),
      request: Schema.Int,
      input: Schema.Json,
      traceId: Schema.String,
      spanId: Schema.String,
      unusedSince: Schema.NullOr(Schema.Finite),
      guessed: Schema.optionalKey(Schema.Boolean),
      outdated: Schema.optionalKey(Schema.Boolean),
    })
    const state: Schema.Codec<State<A, E>, unknown> = Schema.Struct({
      entries: Schema.Record(Schema.String, entry),
      ahead: Schema.optionalKey(Schema.Array(Schema.String)),
    })
    const initialState: State<A, E> = { entries: {} }
    const definition = {
      state,
      initialState,
      actions: {
        requested: Store.action(
          Schema.Struct({
            key: Schema.String,
            input: Schema.Json,
            after: Schema.NullOr(Schema.String),
            traceId: Schema.String,
            spanId: Schema.String,
          }),
          (before: State<A, E>, asked): State<A, E> => ({
            ...before,
            entries: {
              ...before.entries,
              [asked.key]: {
                value: before.entries[asked.key]?.value ?? null,
                error: before.entries[asked.key]?.error ?? null,
                loadedAt: before.entries[asked.key]?.loadedAt ?? null,
                request: (before.entries[asked.key]?.request ?? 0) + 1,
                status: "loading",
                input: asked.input,
                traceId: asked.traceId,
                spanId: asked.spanId,
                unusedSince: before.entries[asked.key]?.unusedSince ?? null,
              },
            },
          }),
        ),
        loaded: Store.action(
          Schema.Struct({
            key: Schema.String,
            request: Schema.Int,
            value: options.success,
            at: Schema.Finite,
          }),
          (before: State<A, E>, answer): State<A, E> =>
            answered(before, answer, (held) => answeredWith(held, answer.value, answer.at)),
        ),
        confirmed: Store.action(
          Schema.Struct({ key: Schema.String, request: Schema.Int, at: Schema.Finite }),
          (before: State<A, E>, answer): State<A, E> =>
            answered(before, answer, (held) => answeredWith(held, held.value, answer.at)),
        ),
        failed: Store.action(
          Schema.Struct({ key: Schema.String, request: Schema.Int, error: options.failure }),
          (before: State<A, E>, answer): State<A, E> =>
            answered(before, answer, (held) => ({
              ...held,
              status: "failed",
              error: answer.error,
            })),
        ),
        patched: Store.action(
          Schema.Struct({ key: Schema.String, value: options.success }),
          (before: State<A, E>, { key: name, value }): State<A, E> =>
            settled(before, name, (held) => guessedOver(held, value)),
        ),
        released: Store.action(
          Schema.Struct({ key: Schema.String, at: Schema.Finite }),
          (before: State<A, E>, { key: name, at }): State<A, E> =>
            settled(before, name, (held) => ({ ...held, unusedSince: at })),
        ),
        held: Store.action(
          Schema.Struct({ key: Schema.String }),
          (before: State<A, E>, { key: name }): State<A, E> =>
            settled(before, name, (entryNow) => ({ ...entryNow, unusedSince: null })),
        ),
        dropped: Store.action(
          Schema.Struct({ key: Schema.String, since: Schema.Finite }),
          (before: State<A, E>, { key: name, since }): State<A, E> =>
            before.entries[name]?.unusedSince === since
              ? { ...before, entries: Record.remove(before.entries, name) }
              : before,
        ),
        streamed: Store.action(state, (before: State<A, E>, sent): State<A, E> => ({
          ...before,
          entries: { ...before.entries, ...sent.entries },
          ...withAhead([...aheadOf(before), ...aheadOf(sent)]),
        })),
        loadedAhead: Store.action(
          Schema.Struct({ key: Schema.String }),
          (before: State<A, E>, { key: name }): State<A, E> => ({
            ...before,
            ...withAhead([...aheadOf(before), name]),
          }),
        ),
        taken: Store.action(
          Schema.Struct({ key: Schema.String }),
          (before: State<A, E>, { key: name }): State<A, E> => ({
            entries: before.entries,
            ...withAhead(aheadOf(before).filter((held) => held !== name)),
          }),
        ),
        invalidated: Store.action(Schema.Void, (before: State<A, E>): State<A, E> => ({
          entries: Record.map(before.entries, outdated),
        })),
      },
      selectors: {
        entries: Store.selector(
          Schema.Record(Schema.String, entry),
          (now: State<A, E>) => now.entries,
        ),
      },
    }
    const base = Store.Tag<Self>()(key, definition)
    type Held = Store.Shape<State<A, E>, typeof definition.actions, typeof definition.selectors>
    type Runner = {
      readonly loads: FiberMap.FiberMap<string>
      readonly drops: FiberMap.FiberMap<string>
      readonly polls: FiberMap.FiberMap<string>
      readonly context: Context.Context<R>
      readonly tracer: Tracer.Tracer
    }
    const runners = new WeakMap<object, Runner>()
    const runnerOf = (store: Held): Effect.Effect<Runner> =>
      Effect.fromNullishOr(runners.get(store)).pipe(Effect.orDie)
    const givenFor = new WeakMap<object, A>()
    const isSame = (one: A, other: A): boolean => {
      if (Object.is(one, other)) return true

      return options.revision !== undefined && options.revision(one) === options.revision(other)
    }
    const isConfirmed = (held: A | null | undefined, value: A): boolean => {
      if (!Predicate.isObjectKeyword(held)) return false

      return Option.exists(Option.fromUndefinedOr(givenFor.get(held)), (given) =>
        isSame(given, value),
      )
    }
    const remembered = (store: Held, name: string, value: A) =>
      Effect.map(store.state.get, (now) => {
        const held = now.entries[name]?.value

        if (Predicate.isObjectKeyword(held)) givenFor.set(held, value)
      })
    const isTaken = (before: Entry<A, E> | undefined, request: number): boolean =>
      before?.request === request && before.guessed !== true
    const arrived = Effect.fnUntraced(function* (
      store: Held,
      name: string,
      request: number,
      value: A,
    ) {
      const at = yield* Clock.currentTimeMillis
      const now = yield* store.state.get
      if (isConfirmed(now.entries[name]?.value, value)) {
        return yield* store.commands.confirmed({ key: name, request, at })
      }

      yield* store.commands.loaded({ key: name, request, value, at })

      if (isTaken(now.entries[name], request)) yield* remembered(store, name, value)
    })
    const fetched = (store: Held, asked: Asked, request: number) =>
      Effect.matchEffect(
        Effect.flatMap(Effect.orDie(Schema.decodeEffect(inputJson)(asked.input)), (input) =>
          Effect.retry(options.load(input), options.retry ?? Schedule.recurs(0)),
        ),
        {
          onFailure: (error) => store.commands.failed({ key: asked.key, request, error }),
          onSuccess: (value) => arrived(store, asked.key, request, value),
        },
      )
    const loading = (store: Held, asked: Asked, request: number): Effect.Effect<void, never, R> =>
      Effect.andThen(
        Effect.updateService(
          Effect.scoped(Effect.annotateSpans(fetched(store, asked, request), "spar.kind", "data")),
          LoadsAround,
          (around) => [...around, { store, name: key }],
        ),
        Effect.flatMap(store.state.get, (now) =>
          isLoading(now.entries[asked.key], request + 1)
            ? loading(store, asked, request + 1)
            : Effect.void,
        ),
      )
    const begun = Effect.fnUntraced(function* (
      store: Held,
      asked: Asked,
      after: string | null,
      from: { readonly traceId: string; readonly spanId: string },
    ) {
      const before = yield* store.state.get
      if (before.entries[asked.key]?.status === "loading") return

      const request = (before.entries[asked.key]?.request ?? 0) + 1
      const runner = yield* runnerOf(store)

      yield* store.commands.requested({ ...asked, after, ...from })

      yield* forkedIn(
        runner.loads,
        asked.key,
        Effect.provide(loading(store, asked, request), runner.context),
      )
    })
    const released = Effect.fnUntraced(function* (store: Held, name: string, at: number) {
      const runner = yield* runnerOf(store)

      yield* store.commands.released({ key: name, at })
      yield* FiberMap.remove(runner.polls, name)
      yield* forkedIn(
        runner.drops,
        name,
        Effect.withTracer(
          Effect.andThen(Effect.sleep(dropAfter), store.commands.dropped({ key: name, since: at })),
          runner.tracer,
        ),
      )

      const now = yield* store.state.get

      yield* Effect.forEach(
        oldestUnused(now).slice(0, Math.max(Object.keys(now.entries).length - keepAtMost, 0)),
        ([other, since]) => store.commands.dropped({ key: other, since }),
        { discard: true },
      )
    })
    const isWanted = (held: Entry<A, E>): boolean =>
      held.value === null || (options.refetchWhile?.(held.value) ?? true)
    const pollOnce = (store: Held, name: string, visible: Reactive<boolean>) =>
      Effect.flatMap(Effect.all([visible.get, store.state.get]), ([onScreen, now]) => {
        if (!onScreen) return Effect.void

        return Effect.forEach(
          Option.toArray(Option.filter(Option.fromUndefinedOr(now.entries[name]), isWanted)),
          (held) => begun(store, { key: name, input: held.input }, null, untraced),
          { discard: true },
        )
      })
    const polled = (store: Held, name: string, visible: Reactive<boolean>) =>
      Effect.forEach(
        Option.toArray(refetchEvery),
        (every) =>
          Effect.flatMap(runnerOf(store), (runner) =>
            FiberMap.run(
              runner.polls,
              name,
              Effect.withTracer(
                Effect.forever(Effect.andThen(Effect.sleep(every), pollOnce(store, name, visible))),
                runner.tracer,
              ),
              { onlyIfMissing: true },
            ),
          ),
        { discard: true },
      )
    const running = Effect.fnUntraced(function* (store: Held) {
      const loads = yield* FiberMap.make<string>()
      const drops = yield* FiberMap.make<string>()
      const polls = yield* FiberMap.make<string>()
      const context = yield* Effect.context<R>()
      const tracer = yield* Effect.tracer

      runners.set(store, { loads, drops, polls, context, tracer })

      return store
    })
    const askedFor = (input: Option.Option<unknown>): Option.Option<Asked> =>
      Option.map(Option.flatMap(input, Schema.encodeUnknownOption(inputJson)), (encoded) => ({
        key: Formatter.formatJson(encoded),
        input: encoded,
      }))
    const ensured = Effect.fnUntraced(function* (
      asked: Option.Option<Asked>,
      after: string | null,
    ) {
      const store = yield* Effect.service(base)
      const now = yield* Clock.currentTimeMillis
      const onServer = yield* OnServer
      const expected = yield* Expected
      const coming = yield* expected.get
      const held = yield* store.state.get
      const span = yield* Effect.option(Effect.currentSpan)
      const from = Option.match(span, {
        onNone: () => ({ traceId: "", spanId: "" }),
        onSome: (current) => ({ traceId: current.traceId, spanId: current.spanId }),
      })

      yield* Effect.forEach(
        Option.toArray(asked),
        (wanted) => {
          const known = held.entries[wanted.key]
          const request = Effect.annotateSpans(
            Effect.andThen(
              begun(store, wanted, after, from),
              onServer ? store.commands.loadedAhead({ key: wanted.key }) : Effect.void,
            ),
            {
              "spar.kind": "data",
              "spar.query.after": after ?? "",
              "spar.query.input": wanted.key,
            },
          )
          if (known === undefined && coming) return Effect.void
          if (known === undefined) return request
          if (loadedAhead(held, wanted.key, onServer)) {
            return Effect.andThen(store.commands.taken({ key: wanted.key }), served(wanted, known))
          }
          if (stands(known, now, staleAfter, onServer)) return served(wanted, known)

          return request
        },
        { discard: true },
      )
    })
    const served = (wanted: Asked, hit: Entry<A, E>) =>
      Effect.withSpan(
        Timeline.note("data", `${key}/served`, () => ({ key: wanted.key, from: hit.traceId })),
        `${key}/served`,
        {
          captureStackTrace: false,
          attributes: { "spar.kind": "data", "spar.query.served_from": hit.traceId },
          links: linksTo(hit),
        },
      )
    const settledInput = (asked: Reactive<Option.Option<Asked>>) =>
      Option.match(debounce, {
        onNone: () => Effect.succeed(asked),
        onSome: (quiet) =>
          Effect.flatMap(asked.get, (first) =>
            fromStream(first, Stream.debounce(asked.changes, quiet)),
          ),
      })
    const asking = Effect.fnUntraced(function* (input: unknown) {
      const store = yield* Effect.service(base)
      const wanted = yield* settledInput(map(optionalOf(input), askedFor))
      const after = Option.getOrNull(sourceOf(input))
      const context = yield* Effect.context<Self>()
      const visible = yield* Events.visible

      const first = yield* wanted.get
      const users = usersOf(store)
      const current = Cell.make(first)
      const taken = (asked: Option.Option<Asked>) =>
        Effect.forEach(
          Option.toArray(asked),
          (target) =>
            Effect.flatMap(store.state.get, (now) =>
              Effect.andThen(
                isBack(counted(users, target.key, 1), now.entries[target.key])
                  ? store.commands.held({ key: target.key })
                  : Effect.void,
                polled(store, target.key, visible),
              ),
            ),
          { discard: true },
        )
      const given = (asked: Option.Option<Asked>) =>
        Effect.forEach(
          Option.toArray(asked),
          (target) =>
            counted(users, target.key, -1) === 0
              ? Effect.flatMap(Clock.currentTimeMillis, (at) => released(store, target.key, at))
              : Effect.void,
          { discard: true },
        )
      const moved = (next: Option.Option<Asked>) =>
        Effect.suspend(() => {
          const before = current.read()

          current.write(next)

          return Effect.andThen(given(before), taken(next))
        })

      yield* taken(first)
      yield* Effect.addFinalizer(() => Effect.suspend(() => given(current.read())))
      yield* ensured(first, after)
      yield* Effect.forkScoped(
        Stream.runForEach(
          Stream.drop(
            Stream.changesWith(Stream.concat(Stream.succeed(first), wanted.changes), sameKey),
            1,
          ),
          (next) => Effect.provide(Effect.andThen(moved(next), ensured(next, after)), context),
        ),
        { startImmediately: true },
      )

      const expected = yield* Expected
      const allSent = map(expected, (still) => !still)
      const online = yield* Events.online

      yield* Effect.forkScoped(
        Stream.runForEach(
          Stream.mergeAll([returning(visible), returning(online), returning(allSent)], {
            concurrency: "unbounded",
          }),
          () =>
            Effect.flatMap(wanted.get, (asked) => Effect.provide(ensured(asked, after), context)),
        ),
        { startImmediately: true },
      )

      const both = yield* zip(store.state, wanted)
      const held = map(both, ([now, asked]) =>
        Option.getOrUndefined(Option.map(asked, (target) => now.entries[target.key])),
      )

      const value = map(held, (entryNow) => entryNow?.value ?? null)
      const firstValue = yield* value.get
      const kept = Cell.make<A | null>(firstValue)

      yield* observed(value, (now) => kept.write(now ?? kept.read()))

      const withKept = yield* zip(held, fromCell(kept))
      const result = map(withKept, ([entryNow, last]) => resultOf(entryNow, last))

      sourced(result, `${key} . result`)

      return {
        result,
        refetch: Effect.flatMap(wanted.get, (asked) =>
          Effect.forEach(
            Option.toArray(asked),
            (target) => begun(store, target, after, { traceId: "", spanId: "" }),
            { discard: true },
          ),
        ),
      }
    })
    const ask = (input: Input<I>) => asking(input)
    const read = (input: I): Effect.Effect<A | null, never, Self> =>
      Effect.map(
        Effect.flatMap(Effect.service(base), (store) => store.state.get),
        (now) =>
          Option.getOrNull(
            Option.flatMap(askedFor(Option.some(input)), (asked) =>
              Option.fromNullishOr(now.entries[asked.key]?.value),
            ),
          ),
      )
    const patched = Effect.fnUntraced(function* (input: I, patch: (value: A) => A) {
      const store = yield* Effect.service(base)
      const now = yield* store.state.get
      const changed = Option.flatMap(askedFor(Option.some(input)), (asked) =>
        Option.map(Option.fromNullishOr(now.entries[asked.key]?.value), (value) => ({
          key: asked.key,
          value: patch(value),
        })),
      )

      yield* Effect.forEach(Option.toArray(changed), store.commands.patched, { discard: true })
    })
    const pages = Effect.fnUntraced(function* (paging: {
      readonly first: I
      readonly next: (page: A, input: I) => Option.Option<I>
    }) {
      const store = yield* Effect.service(base)
      const scope = yield* Effect.scope
      const context = yield* Effect.context<Self>()
      const inputs = yield* UiState.make(`${key} pages`, Schema.Array(options.input), [
        paging.first,
      ])
      const started = Cell.make<ReadonlySet<string>>(new Set())
      const nameOf = (input: I): string => Option.getOrThrow(askedFor(Option.some(input))).key
      const begin = (input: I) =>
        Effect.suspend(() => {
          if (started.read().has(nameOf(input))) return Effect.void

          started.write(new Set([...started.read(), nameOf(input)]))

          return Effect.asVoid(
            Effect.provide(Effect.provideService(asking(input), Scope.Scope, scope), context),
          )
        })
      const beginAll = (all: ReadonlyArray<I>) => Effect.forEach(all, begin, { discard: true })
      const opened = yield* inputs.get

      yield* beginAll(opened)
      yield* Effect.forkScoped(Stream.runForEach(inputs.changes, beginAll), {
        startImmediately: true,
      })

      const both = yield* zip(store.state, inputs)
      const entriesOf = ([now, all]: readonly [State<A, E>, ReadonlyArray<I>]) =>
        all.map((input) => [input, now.entries[nameOf(input)]] as const)
      const following = (seen: readonly [State<A, E>, ReadonlyArray<I>]): Option.Option<I> =>
        Option.filter(
          Option.flatMap(Array.last(entriesOf(seen)), ([input, held]) =>
            Option.flatMap(Option.fromNullishOr(held?.value), (page) => paging.next(page, input)),
          ),
          (input) => !seen[1].some((had) => nameOf(had) === nameOf(input)),
        )
      const asBefore = steady(sameItems<A>, (all) => all)
      const seenFirst = yield* both.get
      const upcoming = Cell.make<Option.Option<I>>(following(seenFirst))

      yield* observed(both, (seen) => upcoming.write(following(seen)))

      return {
        pages: map(both, (seen) =>
          asBefore(
            entriesOf(seen).flatMap(([, held]) =>
              Option.toArray(Option.fromNullishOr(held?.value)),
            ),
          ),
        ),
        loading: map(both, (seen) =>
          entriesOf(seen).some(([, held]) => held === undefined || held.status === "loading"),
        ),
        failed: map(both, (seen) => entriesOf(seen).some(([, held]) => held?.status === "failed")),
        more: map(fromCell(upcoming), Option.isSome),
        loadMore: UiState.update(inputs, (all) => [...all, ...Option.toArray(upcoming.read())]),
      }
    })
    const invalidate = Effect.gen(function* () {
      const store = yield* Effect.service(base)
      const around = yield* LoadsAround

      if (around.some((load) => load.store === store)) {
        return yield* noticed(
          "SPAR_QUERY_INVALIDATES_ITSELF",
          `${key}/invalidate`,
          `${key} was invalidated from its own load (${pathOf(around)}), which would load it again without end. That invalidate was refused: nothing was loaded again.`,
        )
      }

      yield* store.commands.invalidated()

      const now = yield* store.state.get

      yield* Effect.forEach(
        Record.toEntries(now.entries).filter(([, held]) => held.unusedSince === null),
        ([name, held]) =>
          begun(store, { key: name, input: held.input }, null, { traceId: "", spanId: "" }),
        { discard: true },
      )
    })
    const sending = Effect.fnUntraced(function* <P, PI, SE, SR>(
      name: string,
      payload: Schema.Codec<P, PI>,
      change: {
        readonly input: (payload: P) => I
        readonly patch: (value: A, payload: P) => A
        readonly send: (payload: P, idempotencyKey: string) => Effect.Effect<void, SE, SR>
      },
    ): Effect.fn.Return<
      (payload: P) => Effect.Effect<void>,
      never,
      Self | Outbox.Outbox | SecureRandom.SecureRandom | Scope.Scope | SR
    > {
      const context = yield* Effect.context<Self>()
      const reloaded = Effect.provideContext(invalidate, context)
      const queued = yield* Outbox.channel(name, payload, (sent, idempotencyKey) =>
        Effect.andThen(change.send(sent, idempotencyKey), reloaded),
      )

      yield* Effect.forkScoped(
        Stream.runForEach(Outbox.givenUp(name), () => reloaded),
        {
          startImmediately: true,
        },
      )

      return (sent: P) =>
        Effect.andThen(
          Effect.provideContext(
            patched(change.input(sent), (value) => change.patch(value, sent)),
            context,
          ),
          queued(sent),
        )
    })
    const adopted = Effect.fnUntraced(function* (store: Held) {
      const adopters = yield* Adopters
      const decode = Schema.decodeEffect(Schema.toCodecJson(state))

      yield* adopters.register(key, (sent) =>
        Effect.ignore(Effect.flatMap(decode(sent), store.commands.streamed)),
      )

      return store
    })
    const startedAt = (storeKey: string) =>
      Effect.flatMap(Store.made(storeKey, definition, Effect.succeed(initialState)), running)

    return class extends base {
      static readonly live = Layer.effect(base, Effect.flatMap(startedAt(key), adopted))
      static readonly beside = <Props, EC = never, RC = never>(self: Mountable<Props, EC, RC>) =>
        within((place) => Layer.effect(base, startedAt(`${key} @ ${place}`)), key)(self)
      static readonly ask = ask
      static readonly read = read
      static readonly invalidate = invalidate
      static readonly patch = patched
      static readonly sending = sending
      static readonly pages = pages
    }
  }
