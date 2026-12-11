import { Actor } from "@storm/kernel/Actor.ts"
import { FilterChips } from "@storm/design-system/components/FilterChips.tsx"
import { WatchInbox } from "@storm/inbox/Actions.ts"
import { Tab } from "@storm/inbox/Item.ts"
import type { Item, ItemKind } from "@storm/inbox/Item.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import type { InboxItemId } from "@storm/kernel/Ids.ts"
import { Effect, Schedule, Schema, Stream } from "effect"
import { View } from "spar"
import { define, noEvents } from "../shell/Component.ts"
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
import type { LiveState } from "../shell/Live.ts"
import { reconnecting } from "../shell/Reconnect.ts"
import { Sdk } from "../shell/Sdk.ts"
import type { IconName } from "@storm/graph/Events.ts"
import { Icon } from "./Timeline.tsx"

const NoOptions = Schema.Struct({})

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
  const sdk = yield* Sdk
  yield* sdk.actions.call(WatchInbox, undefined).pipe(
    Stream.runForEach((items) => sdk.commands.run(recordInbox, { items })),
    Effect.tapCause((cause) => Effect.logWarning("The inbox lost its feed, trying again", cause)),
    Effect.retry(reconnecting),
    Effect.ignore
  )
})

const ticking = Effect.gen(function* () {
  const sdk = yield* Sdk
  yield* sdk.commands.run(tickClock, {}).pipe(Effect.repeat(Schedule.spaced(clockEvery)))
})

const listOf = (state: LiveState): ReadonlyArray<Item> => shown(state.viewer.inbox, state.now, state.inbox)

const groupLabel = (state: LiveState, group: NodeName): string => {
  const entry = entries(state).find((one) => one.slice.node === group)

  return entry?.leader ?? entry?.slice.display ?? group
}

const groupChoices = (state: LiveState) => [
  { value: everyone, label: "Everyone" },
  ...groups(state.inbox).map((group) => ({ value: group, label: groupLabel(state, group) }))
]

const tabChoices = (state: LiveState) =>
  tabs.map(({ tab, label }) => ({
    value: tab,
    label: tab === "open" ? `${label} ${unread(state.now, state.inbox)}` : label
  }))

const fromText = (item: Item): string => {
  if (Actor.isAnyOf(["Node"])(item.from)) return item.from.node

  if (Actor.isAnyOf(["Person"])(item.from)) return item.from.name

  return item.from.name
}

const agesOf = (state: LiveState): Readonly<Record<string, string>> =>
  Object.fromEntries(listOf(state).map((item) => [item.id, shortAgo(state.now, item.at)]))

const selectedId = (state: LiveState): string => current(state.viewer.inbox, listOf(state))?.id ?? ""

type Press = KeyboardEvent & { readonly currentTarget: HTMLElement }

const plain = (event: Press): boolean => !event.ctrlKey && !event.metaKey && !event.altKey

const keyed: Readonly<Record<string, "down" | "up" | "open" | "read" | "done" | "hour" | "tomorrow" | "reopen">> = {
  j: "down",
  ArrowDown: "down",
  k: "up",
  ArrowUp: "up",
  Enter: "open",
  r: "read",
  d: "done",
  s: "hour",
  S: "tomorrow",
  u: "reopen"
}

export const Inbox = define({
  name: "storm/inbox",
  options: NoOptions,
  publishes: noEvents,
  view: Effect.fn("Inbox")(
    function* (_props: { readonly options: typeof NoOptions.Type }) {
      const sdk = yield* Sdk
      yield* Effect.forkScoped(inboxFeed)
      yield* Effect.forkScoped(ticking)

      const run = {
        down: sdk.commands.run(moveInbox, { by: 1 as const }),
        up: sdk.commands.run(moveInbox, { by: -1 as const }),
        open: sdk.commands.run(openInboxItem, {}),
        read: sdk.commands.run(readInboxItem, {}),
        done: sdk.commands.run(doneInboxItem, {}),
        hour: sdk.commands.run(snoozeInboxItem, { for: "hour" as const }),
        tomorrow: sdk.commands.run(snoozeInboxItem, { for: "tomorrow" as const }),
        reopen: sdk.commands.run(reopenInboxItem, {})
      }

      return {
        ...run,
        items: sdk.live.select(listOf),
        selected: sdk.live.select(selectedId),
        inOpen: sdk.live.select((state) => state.viewer.inbox.tab === "open"),
        tab: sdk.live.select((state) => state.viewer.inbox.tab),
        tabChoices: sdk.live.select(tabChoices),
        group: sdk.live.select((state) => state.viewer.inbox.group ?? everyone),
        groupChoices: sdk.live.select(groupChoices),
        ages: sdk.live.select(agesOf),
        onTab: (tab: string) => sdk.commands.run(setInboxTab, { tab: Schema.decodeUnknownSync(Tab)(tab) }),
        onGroup: (group: string) =>
          sdk.commands.run(setInboxGroup, { group: group === everyone ? null : NodeName.make(group) }),
        onPick: (item: InboxItemId) => sdk.commands.run(selectInboxItem, { item }),
        onKey: (event: Press) => {
          const action = plain(event) ? keyed[event.key] : undefined

          if (action === undefined) return []

          return [Effect.sync(() => event.preventDefault()), run[action]]
        }
      }
    },
    Effect.map(
      View.of((props) => (
        <section class="stage-area inbox" aria-label="Inbox">
          <h2>Inbox</h2>
          <div class="tl-filters">
            <FilterChips label="Show" choices={props.tabChoices} current={props.tab} onPick={props.onTab} />
            <FilterChips label="Who" choices={props.groupChoices} current={props.group} onPick={props.onGroup} />
          </div>
          {props.items.length > 0 ? (
            <div class="in-actions" role="group" aria-label="This item">
              <button type="button" class="tl-follow" onClick={props.open}>
                Open <kbd>Enter</kbd>
              </button>
              <button type="button" class="tl-follow" onClick={props.read}>
                Mark read <kbd>r</kbd>
              </button>
              {props.inOpen ? (
                <>
                  <button type="button" class="tl-follow" onClick={props.done}>
                    Done <kbd>d</kbd>
                  </button>
                  <button type="button" class="tl-follow" onClick={props.hour}>
                    Snooze 1 hour <kbd>s</kbd>
                  </button>
                  <button type="button" class="tl-follow" onClick={props.tomorrow}>
                    Snooze until tomorrow 9:00 <kbd>S</kbd>
                  </button>
                </>
              ) : (
                <button type="button" class="tl-follow" onClick={props.reopen}>
                  Reopen <kbd>u</kbd>
                </button>
              )}
            </div>
          ) : null}
          {props.items.length === 0 ? <p class="muted">Nothing here.</p> : null}
          <ul
            class="in-list"
            role="listbox"
            aria-label="Inbox items"
            tabIndex={0}
            aria-activedescendant={props.selected === "" ? "" : `inbox-${props.selected}`}
            onKeydown={props.onKey}
          >
            {props.items.map((item) => (
              <li
                key={`${item.kind} ${item.id}`}
                id={`inbox-${item.id}`}
                role="option"
                class="in-row"
                data-icon={looks[item.kind].icon}
                aria-selected={String(props.selected === item.id)}
                onClick={props.onPick(item.id)}
              >
                <span class="in-kind">
                  <Icon icon={looks[item.kind].icon} />
                  {looks[item.kind].label}
                </span>
                <span class="in-from">{fromText(item)}</span>
                <span class="in-text">{item.text}</span>
                {item.read ? null : <span class="in-unread">unread</span>}
                <time class="in-age">{props.ages[item.id] ?? ""}</time>
              </li>
            ))}
          </ul>
        </section>
      ))
    )
  )
})
