import { Actor } from "@storm/kernel/Actor.ts"
import { FilterChips } from "@storm/design-system/components/FilterChips.ts"
import type { Choice } from "@storm/design-system/components/FilterChips.ts"
import { flag } from "@storm/design-system/aria.ts"
import { WatchInbox } from "@storm/inbox/Actions.ts"
import type { Item, ItemKind, Tab } from "@storm/inbox/Item.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import type { IconName } from "@storm/graph/Events.ts"
import { Effect, Schedule, Schema, Stream } from "effect"
import { Html } from "effect/ui/html"
import { Placed, register } from "../shell/Component.ts"
import { entries } from "../shell/Derive.ts"
import {
  doneInboxItem,
  moveInbox,
  openInboxItem,
  readInboxItem,
  recordInbox,
  reopenInboxItem,
  selectInboxItem,
  setInboxGroup,
  setInboxTab,
  snoozeInboxItem,
  tickClock
} from "../shell/InboxCommands.ts"
import { current, groups, shortAgo, shown, tabs, unread } from "../shell/InboxRows.ts"
import { LiveRead } from "../shell/Live.ts"
import type { LiveState } from "../shell/Live.ts"
import { reconnecting } from "../shell/Reconnect.ts"
import { Asking, ask, ran, whileShown } from "../shell/Run.ts"
import { StormApi } from "../shell/StormApi.ts"
import { Icon } from "./Icon.ts"

type H = Html.H<Asking>

const everyone = ""

const clockEvery = "30 seconds"

const looks: Readonly<Record<ItemKind, { readonly icon: IconName; readonly label: string }>> = {
  assigned: { icon: "page", label: "Assigned" },
  mention: { icon: "speech", label: "Mention" },
  reply: { icon: "speech", label: "Reply" },
  result: { icon: "rocket", label: "Result" },
  due: { icon: "flask", label: "Due" },
  failed: { icon: "alert", label: "Failed" },
  ask: { icon: "question", label: "Ask" }
}

export const inboxFeed = Effect.gen(function* () {
  const { call } = yield* StormApi
  yield* call(WatchInbox._tag, undefined).pipe(
    Stream.runForEach((items) => recordInbox.run({ items })),
    Effect.tapCause((cause) => Effect.logWarning("The inbox lost its feed, trying again", cause)),
    Effect.retry(reconnecting),
    Effect.ignore
  )
})

const ticking = tickClock.run({}).pipe(Effect.repeat(Schedule.spaced(clockEvery)), Effect.asVoid)

const listOf = (state: LiveState): ReadonlyArray<Item> => shown(state.viewer.inbox, state.now, state.inbox)

const groupLabel = (state: LiveState, group: NodeName): string => {
  const entry = entries(state).find((one) => one.slice.node === group)

  return entry?.leader ?? entry?.slice.display ?? group
}

const groupChoices = (state: LiveState): ReadonlyArray<Choice> => [
  { value: everyone, label: "Everyone" },
  ...groups(state.inbox).map((group) => ({ value: group, label: groupLabel(state, group) }))
]

const tabChoices = (state: LiveState): ReadonlyArray<Choice<Tab>> =>
  tabs.map(({ tab, label }) => ({
    value: tab,
    label: tab === "open" ? `${label} ${unread(state.now, state.inbox)}` : label
  }))

const fromText = (item: Item): string => {
  if (Actor.isAnyOf(["Node"])(item.from)) return item.from.node

  if (Actor.isAnyOf(["Person"])(item.from)) return item.from.name

  return item.from.name
}

const keyed: ReadonlyMap<string, Asking> = new Map([
  ["j", ask(moveInbox, { by: 1 })],
  ["ArrowDown", ask(moveInbox, { by: 1 })],
  ["k", ask(moveInbox, { by: -1 })],
  ["ArrowUp", ask(moveInbox, { by: -1 })],
  ["Enter", ask(openInboxItem, {})],
  ["r", ask(readInboxItem, {})],
  ["d", ask(doneInboxItem, {})],
  ["s", ask(snoozeInboxItem, { for: "hour" })],
  ["S", ask(snoozeInboxItem, { for: "tomorrow" })],
  ["u", ask(reopenInboxItem, {})]
])

type Press = { readonly key: string; readonly ctrl: boolean; readonly meta: boolean; readonly alt: boolean }

const plain = (press: Press): boolean => !press.ctrl && !press.meta && !press.alt

const pressed = (press: Press): Asking | undefined => (plain(press) ? keyed.get(press.key) : undefined)

const groupPicked = (group: string): Asking =>
  ask(setInboxGroup, { group: group === everyone ? null : NodeName.make(group) })

const action = (
  h: H,
  { label, keys, does }: { readonly label: string; readonly keys: string; readonly does: Asking }
) =>
  h.button
    .key(label)
    .attrs({ type: "button", class: "tl-follow" })
    .on("click", does)
    .children(`${label} `, h.kbd.children(keys))

const openActions = (h: H) => [
  action(h, { label: "Done", keys: "d", does: ask(doneInboxItem, {}) }),
  action(h, { label: "Snooze 1 hour", keys: "s", does: ask(snoozeInboxItem, { for: "hour" }) }),
  action(h, { label: "Snooze until tomorrow 9:00", keys: "S", does: ask(snoozeInboxItem, { for: "tomorrow" }) })
]

const Actions = (h: H, inOpen: boolean) =>
  h.div
    .class("in-actions")
    .attrs({ role: "group", "aria-label": "This item" })
    .children(
      action(h, { label: "Open", keys: "Enter", does: ask(openInboxItem, {}) }),
      action(h, { label: "Mark read", keys: "r", does: ask(readInboxItem, {}) }),
      inOpen ? openActions(h) : [action(h, { label: "Reopen", keys: "u", does: ask(reopenInboxItem, {}) })]
    )

const ItemRow = (
  h: H,
  { item, state, selected }: { readonly item: Item; readonly state: LiveState; readonly selected: string }
) =>
  h.li
    .key(`${item.kind} ${item.id}`)
    .attrs({
      id: `inbox-${item.id}`,
      role: "option",
      class: "in-row",
      "data-icon": looks[item.kind].icon,
      "aria-selected": flag(selected === item.id)
    })
    .on("click", ask(selectInboxItem, { item: item.id }))
    .children(
      h.span.class("in-kind").children(Icon(h, { icon: looks[item.kind].icon }), looks[item.kind].label),
      h.span.class("in-from").children(fromText(item)),
      h.span.class("in-text").children(item.text),
      item.read ? null : h.span.class("in-unread").children("unread"),
      h.time.class("in-age").children(shortAgo(state.now, item.at))
    )

const List = (h: H, { state, items }: { readonly state: LiveState; readonly items: ReadonlyArray<Item> }) => {
  const selected = current(state.viewer.inbox, items)?.id ?? ""

  return h.ul
    .attrs({
      class: "in-list",
      role: "listbox",
      "aria-label": "Inbox items",
      tabindex: "0",
      "aria-activedescendant": selected === "" ? "" : `inbox-${selected}`
    })
    .on("keydown", pressed, { preventDefault: true })
    .children(items.map((item) => ItemRow(h, { item, state, selected })))
}

export const Inbox = Html.component({
  name: "Inbox",
  props: Placed,
  model: Schema.Null,
  message: Asking,
  reads: { live: LiveRead }
}).make({
  init: () => null,
  update: { Asked: ($, request) => $.run(ran(request)) },
  subscriptions: () => [whileShown("InboxFeed", inboxFeed), whileShown("InboxClock", ticking)],
  view: (h) => {
    const state = h.reads.live
    const items = listOf(state)

    return h.section
      .class("stage-area inbox")
      .attr("aria-label", "Inbox")
      .children(
        h.h2.children("Inbox"),
        h.div.class("tl-filters").children(
          FilterChips(h, {
            label: "Show",
            choices: tabChoices(state),
            current: state.viewer.inbox.tab,
            onPick: (tab) => ask(setInboxTab, { tab })
          }),
          FilterChips(h, {
            label: "Who",
            choices: groupChoices(state),
            current: state.viewer.inbox.group ?? everyone,
            onPick: groupPicked
          })
        ),
        items.length > 0 ? Actions(h, state.viewer.inbox.tab === "open") : null,
        items.length === 0 ? h.p.class("muted").children("Nothing here.") : null,
        List(h, { state, items })
      )
  }
})

export const inbox = register("storm/inbox", Inbox)
