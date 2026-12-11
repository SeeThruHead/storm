import { MarkEvent, SendFromWindow } from "@storm/graph/Actions.ts"
import { SetPreferences } from "@storm/identity/Actions.ts"
import { MarkDone, MarkRead, Reopen, Snooze } from "@storm/inbox/Actions.ts"
import { Actor } from "@storm/kernel/Actor.ts"
import { ActionKey } from "@storm/kernel/Ids.ts"
import { AnswerQuestion } from "@storm/sessions/Actions.ts"
import { StartTerminal, StopTerminal } from "@storm/sessions/TerminalActions.ts"
import { Brand, DateTime, Duration, Schema, SchemaTransformation } from "effect"

export const UserAction = Schema.Union([
  Schema.TaggedStruct("SendFromWindow", { payload: SendFromWindow.payloadSchema }),
  Schema.TaggedStruct("StartTerminal", { payload: StartTerminal.payloadSchema }),
  Schema.TaggedStruct("StopTerminal", { payload: StopTerminal.payloadSchema }),
  Schema.TaggedStruct("MarkRead", { payload: MarkRead.payloadSchema }),
  Schema.TaggedStruct("MarkDone", { payload: MarkDone.payloadSchema }),
  Schema.TaggedStruct("Reopen", { payload: Reopen.payloadSchema }),
  Schema.TaggedStruct("Snooze", { payload: Snooze.payloadSchema }),
  Schema.TaggedStruct("SetPreferences", { payload: SetPreferences.payloadSchema }),
  Schema.TaggedStruct("AnswerQuestion", { payload: AnswerQuestion.payloadSchema }),
  Schema.TaggedStruct("MarkEvent", { payload: MarkEvent.payloadSchema })
]).pipe(Schema.toTaggedUnion("_tag"))
export type UserAction = typeof UserAction.Type

export const ItemState = Schema.Union([
  Schema.TaggedStruct("Queued", {}),
  Schema.TaggedStruct("Sending", {}),
  Schema.TaggedStruct("Waiting", { retryAt: Schema.DateTimeUtc, tries: Schema.Int }),
  Schema.TaggedStruct("Failed", { reason: Schema.String })
]).pipe(Schema.toTaggedUnion("_tag"))
export type ItemState = typeof ItemState.Type

const queuedState = ItemState.cases.Queued.make({})

const SavedUnconfirmed = Schema.TaggedStruct("Unconfirmed", { reason: Schema.String })

const isUnconfirmed = Schema.is(SavedUnconfirmed)

const SavedItemState = Schema.Union([ItemState, SavedUnconfirmed]).pipe(
  Schema.decodeTo(
    Schema.toType(ItemState),
    SchemaTransformation.transform({
      decode: (state): ItemState => (isUnconfirmed(state) ? queuedState : state),
      encode: (state) => state
    })
  )
)

const pendingFields = {
  key: ActionKey,
  actor: Actor,
  action: UserAction,
  made: Schema.DateTimeUtc,
  trace: Schema.optionalKey(Schema.Struct({ traceId: Schema.String, spanId: Schema.String }))
}

export const Pending = Schema.Struct({ ...pendingFields, state: ItemState })
export type Pending = typeof Pending.Type

export const Saved = Schema.fromJsonString(
  Schema.toCodecJson(Schema.Struct({ ...pendingFields, state: SavedItemState }))
)

export type Outbox = ReadonlyArray<Pending>

export const empty: Outbox = []

export const actorKey = Actor.match({
  Node: (node) => `node:${node.node}`,
  Person: (person) => `person:${person.handle}`,
  System: (system) => `system:${system.name}`
})

const sameActor = (left: Actor, right: Actor): boolean => actorKey(left) === actorKey(right)

type Kind = UserAction["_tag"]

type Payloads = { readonly [Each in Kind]: (typeof UserAction.cases)[Each]["Type"]["payload"] }

type Sendable<Payload> = { readonly payloadSchema: { readonly Type: Payload } }

type KeptOnce = { readonly successSchema: { readonly Type: Brand.Brand<"KeptOnce"> } }

type Lane<Payload> = (payload: Payload) => string

type OutboxEntry<Payload> = { readonly action: Sendable<Payload>; readonly lane: Lane<Payload> }

const keyed = <Payload>(action: Sendable<Payload> & KeptOnce, lane: Lane<Payload>): OutboxEntry<Payload> => ({
  action,
  lane
})

const repeatable = <Payload>(action: Sendable<Payload>, lane: Lane<Payload>): OutboxEntry<Payload> => ({ action, lane })

const inboxItem = (payload: { readonly item: string }): string => `inbox:${payload.item}`

const outboxActions: { readonly [Each in Kind]: OutboxEntry<Payloads[Each]> } = {
  SendFromWindow: keyed(SendFromWindow, (payload) => `window:${payload.window}`),
  StartTerminal: keyed(StartTerminal, () => "terminals"),
  AnswerQuestion: keyed(AnswerQuestion, (payload) => `question:${payload.session}:${payload.question}`),
  MarkEvent: keyed(MarkEvent, (payload) => `mark:${payload.event}`),
  StopTerminal: repeatable(StopTerminal, () => "terminals"),
  SetPreferences: repeatable(SetPreferences, () => "settings"),
  MarkRead: repeatable(MarkRead, inboxItem),
  MarkDone: repeatable(MarkDone, inboxItem),
  Reopen: repeatable(Reopen, inboxItem),
  Snooze: repeatable(Snooze, inboxItem)
}

const laneFor = <Each extends Kind>(kind: Each, payload: Payloads[Each]): string => outboxActions[kind].lane(payload)

export const laneOf = (action: UserAction): string => laneFor(action._tag, action.payload)

export const confirmWithin = Duration.days(7)

export const tooOld = "Not confirmed within 7 days, so it won't be sent again on its own."

const isUnsentState = ItemState.isAnyOf(["Queued", "Waiting"])

const isWaiting = ItemState.isAnyOf(["Waiting"])

const isFailed = ItemState.isAnyOf(["Failed"])

const isQueued = ItemState.isAnyOf(["Queued"])

const isSettingPreferences = UserAction.isAnyOf(["SetPreferences"])

const isUnsent = (item: Pending): boolean => isUnsentState(item.state)

const supersedes =
  (newer: Pending) =>
  (older: Pending): boolean => {
    if (!isSettingPreferences(newer.action)) return false
    if (!isSettingPreferences(older.action)) return false
    if (!sameActor(newer.actor, older.actor)) return false
    return isUnsent(older)
  }

export const queued = (outbox: Outbox, item: Pending): Outbox => [
  ...outbox.filter((older) => older.key !== item.key && !supersedes(item)(older)),
  item
]

const withState =
  (key: ActionKey, next: (item: Pending) => ItemState) =>
  (outbox: Outbox): Outbox =>
    outbox.map((item) => (item.key === key ? { ...item, state: next(item) } : item))

const triesOf = (state: ItemState): number => (isWaiting(state) ? state.tries : 0)

export const longestWait = Duration.seconds(30)

export const waitAfter = (tries: number): Duration.Duration =>
  Duration.min(Duration.times(Duration.millis(500), 2 ** Math.min(tries, 10)), longestWait)

export const sending = (outbox: Outbox, key: ActionKey): Outbox =>
  withState(key, () => ItemState.cases.Sending.make({}))(outbox)

export const unreached = (outbox: Outbox, key: ActionKey, now: DateTime.Utc): Outbox =>
  withState(key, (item): ItemState => {
    const tries = triesOf(item.state) + 1
    return ItemState.cases.Waiting.make({ retryAt: DateTime.addDuration(now, waitAfter(tries - 1)), tries })
  })(outbox)

const isSending = ItemState.isAnyOf(["Sending"])

const afterReload = (state: ItemState): ItemState => (isSending(state) ? queuedState : state)

export const resumed = (outbox: Outbox): Outbox => outbox.map((item) => ({ ...item, state: afterReload(item.state) }))

const isTooOld =
  (now: DateTime.Utc) =>
  (item: Pending): boolean =>
    !isFailed(item.state) && DateTime.isLessThanOrEqualTo(DateTime.addDuration(item.made, confirmWithin), now)

export const expired = (outbox: Outbox, now: DateTime.Utc): Outbox =>
  outbox.some(isTooOld(now))
    ? outbox.map((item) =>
        isTooOld(now)(item) ? { ...item, state: ItemState.cases.Failed.make({ reason: tooOld }) } : item
      )
    : outbox

export const refused = (outbox: Outbox, key: ActionKey, reason: string): Outbox =>
  withState(key, () => ItemState.cases.Failed.make({ reason }))(outbox)

export const retried = (outbox: Outbox, key: ActionKey): Outbox => withState(key, () => queuedState)(outbox)

export const settled = (outbox: Outbox, key: ActionKey): Outbox => outbox.filter((item) => item.key !== key)

export const mine = (outbox: Outbox, actor: Actor): Outbox => outbox.filter((item) => sameActor(item.actor, actor))

const isDue = (item: Pending, now: DateTime.Utc): boolean => {
  if (isQueued(item.state)) return true
  if (!isWaiting(item.state)) return false
  return DateTime.isLessThanOrEqualTo(item.state.retryAt, now)
}

export const isGoing = (item: Pending): boolean => !isFailed(item.state)

const headOf = (lane: ReadonlyArray<Pending> | undefined): ReadonlyArray<Pending> =>
  (lane ?? []).filter(isGoing).slice(0, 1)

export const ready = (outbox: Outbox, actor: Actor, now: DateTime.Utc): Outbox =>
  Object.values(Object.groupBy(mine(outbox, actor), (item) => laneOf(item.action)))
    .flatMap(headOf)
    .filter((item) => isDue(item, now))

export const nextRetry = (outbox: Outbox, actor: Actor): ReadonlyArray<DateTime.Utc> =>
  mine(outbox, actor)
    .flatMap((item) => (isWaiting(item.state) ? [item.state.retryAt] : []))
    .toSorted((left, right) => DateTime.toEpochMillis(left) - DateTime.toEpochMillis(right))
    .slice(0, 1)

export const stoppedReason = (state: ItemState): string | null => (isFailed(state) ? state.reason : null)
