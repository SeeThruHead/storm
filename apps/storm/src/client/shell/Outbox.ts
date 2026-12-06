import { SendFromWindow } from "@storm/graph/Actions.ts"
import { SetPreferences } from "@storm/identity/Actions.ts"
import { MarkDone, MarkRead, Reopen, Snooze } from "@storm/inbox/Actions.ts"
import { Actor } from "@storm/kernel/Actor.ts"
import { ActionKey } from "@storm/kernel/Ids.ts"
import { AnswerQuestion } from "@storm/sessions/Actions.ts"
import { StartTerminal, StopTerminal } from "@storm/sessions/TerminalActions.ts"
import { DateTime, Duration, Schema } from "effect"

export const UserAction = Schema.Union([
  Schema.TaggedStruct("SendFromWindow", { payload: SendFromWindow.payloadSchema }),
  Schema.TaggedStruct("StartTerminal", { payload: StartTerminal.payloadSchema }),
  Schema.TaggedStruct("StopTerminal", { payload: StopTerminal.payloadSchema }),
  Schema.TaggedStruct("MarkRead", { payload: MarkRead.payloadSchema }),
  Schema.TaggedStruct("MarkDone", { payload: MarkDone.payloadSchema }),
  Schema.TaggedStruct("Reopen", { payload: Reopen.payloadSchema }),
  Schema.TaggedStruct("Snooze", { payload: Snooze.payloadSchema }),
  Schema.TaggedStruct("SetPreferences", { payload: SetPreferences.payloadSchema }),
  Schema.TaggedStruct("AnswerQuestion", { payload: AnswerQuestion.payloadSchema })
])
export type UserAction = typeof UserAction.Type

export const ItemState = Schema.Union([
  Schema.TaggedStruct("Queued", {}),
  Schema.TaggedStruct("Sending", {}),
  Schema.TaggedStruct("Waiting", { retryAt: Schema.DateTimeUtc, tries: Schema.Int }),
  Schema.TaggedStruct("Failed", { reason: Schema.String }),
  Schema.TaggedStruct("Unconfirmed", { reason: Schema.String })
])
export type ItemState = typeof ItemState.Type

export const Pending = Schema.Struct({
  key: ActionKey,
  actor: Actor,
  action: UserAction,
  made: Schema.DateTimeUtc,
  state: ItemState,
  trace: Schema.optionalKey(Schema.Struct({ traceId: Schema.String, spanId: Schema.String }))
})
export type Pending = typeof Pending.Type

export const Saved = Schema.fromJsonString(Schema.toCodecJson(Pending))

export type Outbox = ReadonlyArray<Pending>

export const empty: Outbox = []

export const actorKey = (actor: Actor): string => {
  if (actor._tag === "Node") return `node:${actor.node}`
  if (actor._tag === "Person") return `person:${actor.handle}`
  return `system:${actor.name}`
}

const sameActor = (left: Actor, right: Actor): boolean => actorKey(left) === actorKey(right)

export const laneOf = (action: UserAction): string => {
  if (action._tag === "SendFromWindow") return `window:${action.payload.window}`
  if (action._tag === "StartTerminal" || action._tag === "StopTerminal") return "terminals"
  if (action._tag === "SetPreferences") return "settings"
  if (action._tag === "AnswerQuestion") return `question:${action.payload.session}:${action.payload.question}`
  return `inbox:${action.payload.item}`
}

export const repeatsSafely: { readonly [Kind in UserAction["_tag"]]: boolean } = {
  SetPreferences: true,
  MarkRead: true,
  MarkDone: true,
  Reopen: true,
  Snooze: true,
  StopTerminal: true,
  SendFromWindow: false,
  StartTerminal: false,
  AnswerQuestion: false
}

export const notConfirmed = "Storm could not be reached while this was on its way, so it may or may not have arrived."

export const confirmWithin = Duration.days(7)

export const tooOld = "Not confirmed within 7 days, so it won't be sent again on its own."

const repeats = (item: Pending): boolean => repeatsSafely[item.action._tag]

const isUnsent = (item: Pending): boolean => item.state._tag === "Queued" || item.state._tag === "Waiting"

const supersedes =
  (newer: Pending) =>
  (older: Pending): boolean => {
    if (newer.action._tag !== "SetPreferences") return false
    if (older.action._tag !== "SetPreferences") return false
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

const triesOf = (state: ItemState): number => (state._tag === "Waiting" ? state.tries : 0)

export const longestWait = Duration.seconds(30)

export const waitAfter = (tries: number): Duration.Duration =>
  Duration.min(Duration.times(Duration.millis(500), 2 ** Math.min(tries, 10)), longestWait)

export const sending = (outbox: Outbox, key: ActionKey): Outbox => withState(key, () => ({ _tag: "Sending" }))(outbox)

export const unreached = (outbox: Outbox, key: ActionKey, now: DateTime.Utc): Outbox =>
  withState(key, (item): ItemState => {
    if (!repeats(item)) return { _tag: "Unconfirmed", reason: notConfirmed }
    const tries = triesOf(item.state) + 1
    return { _tag: "Waiting", retryAt: DateTime.addDuration(now, waitAfter(tries - 1)), tries }
  })(outbox)

const afterReload = (item: Pending): ItemState => {
  if (item.state._tag !== "Sending") return item.state
  return repeats(item) ? { _tag: "Queued" } : { _tag: "Unconfirmed", reason: notConfirmed }
}

export const resumed = (outbox: Outbox): Outbox => outbox.map((item) => ({ ...item, state: afterReload(item) }))

const isTooOld =
  (now: DateTime.Utc) =>
  (item: Pending): boolean =>
    item.state._tag !== "Failed" && DateTime.isLessThanOrEqualTo(DateTime.addDuration(item.made, confirmWithin), now)

export const expired = (outbox: Outbox, now: DateTime.Utc): Outbox =>
  outbox.some(isTooOld(now))
    ? outbox.map((item) => (isTooOld(now)(item) ? { ...item, state: { _tag: "Failed", reason: tooOld } } : item))
    : outbox

export const refused = (outbox: Outbox, key: ActionKey, reason: string): Outbox =>
  withState(key, () => ({ _tag: "Failed", reason }))(outbox)

export const retried = (outbox: Outbox, key: ActionKey): Outbox => withState(key, () => ({ _tag: "Queued" }))(outbox)

export const settled = (outbox: Outbox, key: ActionKey): Outbox => outbox.filter((item) => item.key !== key)

export const mine = (outbox: Outbox, actor: Actor): Outbox => outbox.filter((item) => sameActor(item.actor, actor))

const isDue = (item: Pending, now: DateTime.Utc): boolean => {
  if (item.state._tag === "Queued") return true
  if (item.state._tag !== "Waiting") return false
  return DateTime.isLessThanOrEqualTo(item.state.retryAt, now)
}

const isGoing = (item: Pending): boolean => item.state._tag !== "Failed" && item.state._tag !== "Unconfirmed"

const headOf = (lane: ReadonlyArray<Pending> | undefined): ReadonlyArray<Pending> =>
  (lane ?? []).filter(isGoing).slice(0, 1)

export const ready = (outbox: Outbox, actor: Actor, now: DateTime.Utc): Outbox =>
  Object.values(Object.groupBy(mine(outbox, actor), (item) => laneOf(item.action)))
    .flatMap(headOf)
    .filter((item) => isDue(item, now))

export const nextRetry = (outbox: Outbox, actor: Actor): ReadonlyArray<DateTime.Utc> =>
  mine(outbox, actor)
    .flatMap((item) => (item.state._tag === "Waiting" ? [item.state.retryAt] : []))
    .toSorted((left, right) => DateTime.toEpochMillis(left) - DateTime.toEpochMillis(right))
    .slice(0, 1)

export const stoppedReason = (state: ItemState): string | null =>
  state._tag === "Failed" || state._tag === "Unconfirmed" ? state.reason : null
