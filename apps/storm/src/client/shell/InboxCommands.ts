import { Item, Tab } from "@storm/inbox/Item.ts"
import { Actor } from "@storm/kernel/Actor.ts"
import { InboxItemId, NodeName } from "@storm/kernel/Ids.ts"
import { Ref } from "@storm/kernel/Ref.ts"
import { DateTime, Effect, Option, Schema } from "effect"
import { chatFor, define, openChat } from "./Commands.ts"
import type { Needs } from "./Commands.ts"
import { current, inAnHour, moved, shown, tomorrowAtNine } from "./InboxRows.ts"
import { Live } from "./Live.ts"
import type { LiveState } from "./Live.ts"
import { UserAction } from "./Outbox.ts"
import { OutboxSender } from "./OutboxSender.ts"

export const SnoozeFor = Schema.Literals(["hour", "tomorrow"])

export type SnoozeFor = typeof SnoozeFor.Type

const listOf = (state: LiveState) => shown(state.viewer.inbox, state.now, state.inbox)

const focused = (state: LiveState): Option.Option<Item> =>
  Option.fromNullishOr(current(state.viewer.inbox, listOf(state)))

const ticked = Effect.gen(function* () {
  const live = yield* Live
  const now = yield* DateTime.now
  yield* live.commands.clockTicked(now)
})

export const tickClock = define("clock.tick", Schema.Struct({}), () => ticked)

export const recordInbox = define("inbox.record", Schema.Struct({ items: Schema.Array(Item) }), ({ items }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.inboxLoaded(items))
)

export const setInboxTab = define("inbox.tab", Schema.Struct({ tab: Tab }), ({ tab }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.inboxTabSet(tab))
)

export const setInboxGroup = define("inbox.group", Schema.Struct({ group: Schema.NullOr(NodeName) }), ({ group }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.inboxGroupSet(group))
)

export const selectInboxItem = define("inbox.select", Schema.Struct({ item: InboxItemId }), ({ item }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.inboxSelected(item))
)

const movedBy = Effect.fn("InboxCommands.movedBy")(function* (by: -1 | 1) {
  const live = yield* Live
  const state = yield* live.state.get
  yield* live.commands.inboxSelected(moved(state.viewer.inbox, listOf(state), by))
})

export const moveInbox = define("inbox.move", Schema.Struct({ by: Schema.Literals([-1, 1]) }), ({ by }) => movedBy(by))

const onFocused = <E>(what: string, act: (item: Item) => Effect.Effect<void, E, Needs>) =>
  Effect.gen(function* () {
    const live = yield* Live
    yield* ticked
    const state = yield* live.state.get
    yield* Option.match(focused(state), { onNone: () => Effect.void, onSome: act })
  }).pipe(
    Effect.tapCause((cause) => Effect.logWarning(`Could not ${what}`, cause)),
    Effect.ignore
  )

const leaving = Effect.fn("InboxCommands.leaving")(function* <E>(
  item: Item,
  act: Effect.Effect<void, E, OutboxSender>
) {
  const live = yield* Live
  const state = yield* live.state.get
  const list = listOf(state)
  const away = list.at(-1)?.id === item.id ? -1 : 1
  const next = moved({ ...state.viewer.inbox, selected: item.id }, list, away)
  yield* act
  yield* live.commands.inboxSelected(next === item.id ? null : next)
})

type Marking = typeof UserAction.cases.MarkRead | typeof UserAction.cases.MarkDone | typeof UserAction.cases.Reopen

const marked = (item: Item, marking: Marking) =>
  Effect.flatMap(Effect.service(OutboxSender), (outbox) => outbox.queue(marking.make({ payload: { item: item.id } })))

export const readInboxItem = define("inbox.read", Schema.Struct({}), () =>
  onFocused("mark the item read", (item) => Effect.asVoid(marked(item, UserAction.cases.MarkRead)))
)

export const doneInboxItem = define("inbox.done", Schema.Struct({}), () =>
  onFocused("mark the item done", (item) => leaving(item, marked(item, UserAction.cases.MarkDone)))
)

export const reopenInboxItem = define("inbox.reopen", Schema.Struct({}), () =>
  onFocused("reopen the item", (item) => leaving(item, marked(item, UserAction.cases.Reopen)))
)

const untilFor = Effect.fn("InboxCommands.untilFor")(function* (snooze: SnoozeFor) {
  const now = yield* DateTime.now

  if (snooze === "hour") return inAnHour(now)

  return tomorrowAtNine(DateTime.makeZonedUnsafe(now, { timeZone: DateTime.zoneMakeLocal() }))
})

const snoozed = Effect.fn("InboxCommands.snoozed")(function* (item: Item, snooze: SnoozeFor) {
  const outbox = yield* OutboxSender
  const until = yield* untilFor(snooze)
  yield* outbox.queue(UserAction.cases.Snooze.make({ payload: { item: item.id, until } }))
})

export const snoozeInboxItem = define("inbox.snooze", Schema.Struct({ for: SnoozeFor }), (args) =>
  onFocused("snooze the item", (item) => leaving(item, snoozed(item, args.for)))
)

const chatOf = (state: LiveState, item: Item): Option.Option<NodeName> => {
  if (Ref.isAnyOf(["MessageRef"])(item.ref)) return chatFor(state, item.ref.from, item.ref.to)

  return Actor.isAnyOf(["Node"])(item.from) ? Option.some(item.from.node) : Option.none()
}

const opened = Effect.fn("InboxCommands.opened")(function* (item: Item) {
  const live = yield* Live
  const state = yield* live.state.get
  yield* marked(item, UserAction.cases.MarkRead)
  yield* openChat(item.slice, chatOf(state, item))
})

export const openInboxItem = define("inbox.open", Schema.Struct({}), () => onFocused("open the item", opened))
