import type { MarkEvent } from "@storm/graph/Actions.ts"
import { Flow } from "@storm/graph/Flow.ts"
import type { Message } from "@storm/graph/NodeKind.ts"
import type { Actor } from "@storm/kernel/Actor.ts"
import { ActionKey, MarkId, generateId } from "@storm/kernel/Ids.ts"
import {
  Cause,
  Context,
  DateTime,
  Duration,
  Effect,
  Layer,
  Option,
  Predicate,
  Result,
  Semaphore,
  Stream,
  Tracer
} from "effect"
import { SecureRandom } from "effect/crypto"
import { Live } from "./Live.ts"
import * as Outbox from "./Outbox.ts"
import { ItemState, UserAction } from "./Outbox.ts"
import type { Pending } from "./Outbox.ts"
import { OutboxStore } from "./OutboxStore.ts"
import { reconnecting } from "./Reconnect.ts"
import { StormApi } from "./StormApi.ts"
import { refreshTerminals } from "./TerminalList.ts"

export class OutboxSender extends Context.Service<
  OutboxSender,
  {
    readonly queue: (action: UserAction) => Effect.Effect<void>
    readonly retry: (key: ActionKey) => Effect.Effect<void>
    readonly discard: (key: ActionKey) => Effect.Effect<void>
  }
>()("storm/client/OutboxSender") {}

const checkEvery = "1 second"

const refusals: Readonly<Record<string, string>> = {
  NotAWindow: "This is not a window, so nothing can be sent from it.",
  Unconnected: "This window has no edges yet, so a message would go nowhere.",
  NoOutlet: "An edge out of this window has nothing listening on it.",
  Undelivered: "The message could not be delivered."
}

type Failure = Effect.Error<ReturnType<typeof delivered>>

const reasonOf = (error: Failure): string => {
  const known = refusals[error._tag]

  if (known !== undefined) return known

  return Predicate.isString(error.message) && error.message !== "" ? error.message : error._tag
}

const isUnreached = (error: Failure): boolean => Predicate.isTagged(error, "RpcClientError")

const toSent = (message: Message) => Flow.cases.MessageSent.make(message)

const markFactWithin = Duration.seconds(5)

const markLanded = Effect.fn("OutboxSender.markLanded")(function* (id: MarkId) {
  const live = yield* Live
  const now = yield* live.state.get
  yield* Stream.concat(Stream.make(now), live.state.changes).pipe(
    Stream.filter((state) => state.landedMarks.includes(id)),
    Stream.runHead,
    Effect.timeoutOption(markFactWithin)
  )
})

const markSaved = Effect.fn("OutboxSender.markSaved")(function* (payload: typeof MarkEvent.payloadSchema.Type) {
  const { call } = yield* StormApi
  const marked = yield* call("MarkEvent", payload)

  if (marked.id === undefined) return

  return yield* markLanded(marked.id)
})

const delivered = Effect.fn("OutboxSender.delivered")(function* (item: Pending) {
  const { call } = yield* StormApi
  const live = yield* Live
  const { action, key } = item

  if (UserAction.isAnyOf(["SendFromWindow"])(action)) {
    const messages = yield* call("SendFromWindow", { ...action.payload, key })

    return yield* live.commands.messagesSent(messages.map(toSent))
  }

  if (UserAction.isAnyOf(["StartTerminal"])(action)) {
    const started = yield* call("StartTerminal", { ...action.payload, key })
    yield* refreshTerminals

    return yield* live.commands.panePicked(started.id)
  }

  if (UserAction.isAnyOf(["StopTerminal"])(action)) {
    yield* call("StopTerminal", action.payload)
    yield* refreshTerminals

    return yield* live.commands.panePicked(null)
  }

  if (UserAction.isAnyOf(["MarkEvent"])(action)) return yield* markSaved(action.payload)

  if (UserAction.isAnyOf(["SetPreferences"])(action))
    return yield* Effect.asVoid(call("SetPreferences", action.payload))

  if (UserAction.isAnyOf(["AnswerQuestion"])(action)) return yield* call("AnswerQuestion", { ...action.payload, key })

  if (UserAction.isAnyOf(["Snooze"])(action)) return yield* Effect.asVoid(call("Snooze", action.payload))

  return yield* Effect.asVoid(call(action._tag, action.payload))
})

const lockHeld = Effect.fn("OutboxSender.lockHeld")(function* (name: string) {
  const locks = globalThis.navigator?.locks ?? null

  if (locks === null) return
  const acquired = Promise.withResolvers<void>()
  const released = Promise.withResolvers<void>()
  yield* Effect.sync(() => {
    void locks.request(name, () => {
      acquired.resolve()

      return released.promise
    })
  })
  yield* Effect.addFinalizer(() => Effect.sync(() => released.resolve()))
  yield* Effect.promise(() => acquired.promise)
})

const outcome = (outbox: Outbox.Outbox, item: Pending, cause: Cause.Cause<Failure>, now: DateTime.Utc) => {
  const failure = Cause.findErrorOption(cause)

  if (Option.isNone(failure)) return Outbox.unreached(outbox, item.key, now)

  if (isUnreached(failure.value)) return Outbox.unreached(outbox, item.key, now)

  return Outbox.refused(outbox, item.key, reasonOf(failure.value))
}

const traced = <A, E, R>(item: Pending, work: Effect.Effect<A, E, R>) =>
  item.trace === undefined ? work : Effect.withParentSpan(work, Tracer.externalSpan(item.trace))

const make = Effect.gen(function* () {
  const live = yield* Live
  const store = yield* OutboxStore
  const api = yield* StormApi
  const turn = yield* Semaphore.make(1)

  const updated = Effect.fn("OutboxSender.updated")(function* <A>(
    change: (outbox: Outbox.Outbox) => readonly [Outbox.Outbox, A]
  ) {
    const before = (yield* live.state.get).outbox
    const [after, result] = change(before)

    if (after === before) return result
    const kept = new Set(after.map((item) => item.key))
    yield* Effect.forEach(
      after.filter((item) => !before.includes(item)),
      store.save,
      { discard: true }
    )
    yield* Effect.forEach(
      before.filter((item) => !kept.has(item.key)),
      (item) => store.remove(item.actor, item.key),
      { discard: true }
    )
    yield* live.commands.outboxIs(after)

    return result
  })

  const changed = (change: (outbox: Outbox.Outbox) => Outbox.Outbox) =>
    turn.withPermits(1)(updated((outbox) => [change(outbox), undefined] as const))

  const signedIn = Effect.gen(function* () {
    const state = yield* live.state.get

    if (state.me !== null) return state.me

    return yield* live.state.changes.pipe(
      Stream.filterMap((next) => (next.me === null ? Result.failVoid : Result.succeed(next.me))),
      Stream.runHead,
      Effect.flatMap(Effect.fromOption),
      Effect.orDie
    )
  })

  const sent = (item: Pending) =>
    traced(item, delivered(item)).pipe(
      Effect.provideService(Live, live),
      Effect.provideService(StormApi, api),
      Effect.matchCauseEffect({
        onSuccess: () => changed((outbox) => Outbox.settled(outbox, item.key)),
        onFailure: (cause) =>
          Effect.flatMap(DateTime.now, (now) => changed((outbox) => outcome(outbox, item, cause, now)))
      })
    )

  const claimed = (me: Actor, now: DateTime.Utc) =>
    turn.withPermits(1)(
      updated((outbox) => {
        const current = Outbox.expired(outbox, now)
        const due = Outbox.ready(current, me, now)

        return [due.reduce((next, item) => Outbox.sending(next, item.key), current), due] as const
      })
    )

  const dispatched = Effect.fn("OutboxSender.dispatched")(function* (me: Actor) {
    const now = yield* DateTime.now
    const due = yield* claimed(me, now)
    yield* Effect.forEach(due, (item) => Effect.forkScoped(sent(item)), { discard: true })
  })

  const reloaded = (me: Actor) => turn.withPermits(1)(Effect.flatMap(store.load(me), live.commands.outboxIs))

  const running = Effect.gen(function* () {
    const me = yield* api.call("WhoAmI", undefined).pipe(Effect.retry(reconnecting), Effect.orDie)
    yield* live.commands.signedIn(me)
    yield* reloaded(me)
    yield* Effect.forkScoped(Stream.runForEach(store.changed(me), () => reloaded(me)))
    yield* lockHeld(`storm-outbox/${Outbox.actorKey(me)}`)
    yield* changed(Outbox.resumed)
    yield* Stream.merge(
      live.state.changes.pipe(
        Stream.map((state) => state.outbox),
        Stream.changes,
        Stream.map(() => undefined)
      ),
      Stream.tick(checkEvery)
    ).pipe(Stream.runForEach(() => dispatched(me)))
  })

  yield* Effect.forkScoped(
    running.pipe(Effect.tapCause((cause) => Effect.logError("The outbox stopped sending", cause)))
  )

  const queue = Effect.fn("OutboxSender.queue")(function* (action: UserAction) {
    const actor = yield* signedIn
    const key = yield* generateId(ActionKey).pipe(Effect.provide(SecureRandom.layerWebCrypto), Effect.orDie)
    const made = yield* DateTime.now
    const span = yield* Effect.option(Effect.currentSpan)

    const trace = Option.match(span, {
      onNone: () => ({}),
      onSome: (current) => ({ trace: { traceId: current.traceId, spanId: current.spanId } })
    })

    yield* changed((outbox) =>
      Outbox.queued(outbox, { key, actor, action, made, state: ItemState.cases.Queued.make({}), ...trace })
    )
  })

  return OutboxSender.of({
    queue,
    retry: (key) => changed((outbox) => Outbox.retried(outbox, key)),
    discard: (key) => changed((outbox) => Outbox.settled(outbox, key))
  })
})

export const layer = Layer.effect(OutboxSender, make)
