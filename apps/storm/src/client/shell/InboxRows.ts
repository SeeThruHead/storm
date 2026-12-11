import { Tab, isUnread, newestFirst, tabOf } from "@storm/inbox/Item.ts"
import type { Item } from "@storm/inbox/Item.ts"
import { InboxItemId, NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Schema } from "effect"

export const InboxReading = Schema.Struct({
  tab: Tab,
  group: Schema.NullOr(NodeName),
  selected: Schema.NullOr(InboxItemId)
})

export type InboxReading = typeof InboxReading.Type

export const openTab: InboxReading = { tab: "open", group: null, selected: null }

export const tabs: ReadonlyArray<{ readonly tab: Tab; readonly label: string }> = [
  { tab: "open", label: "Open" },
  { tab: "snoozed", label: "Snoozed" },
  { tab: "done", label: "Done" }
]

const inGroup = (reading: InboxReading) => (item: Item) => reading.group === null || item.slice === reading.group

export const shown = (reading: InboxReading, now: DateTime.Utc, items: ReadonlyArray<Item>): ReadonlyArray<Item> =>
  newestFirst(items)
    .filter((item) => tabOf(now)(item) === reading.tab)
    .filter(inGroup(reading))

export const unread = (now: DateTime.Utc, items: ReadonlyArray<Item>): number => items.filter(isUnread(now)).length

export const current = (reading: InboxReading, list: ReadonlyArray<Item>): Item | undefined =>
  list.find((item) => item.id === reading.selected) ?? list[0]

export const moved = (reading: InboxReading, list: ReadonlyArray<Item>, by: number): InboxItemId | null => {
  const at = Math.max(
    0,
    list.findIndex((item) => item.id === current(reading, list)?.id)
  )

  const next = list[Math.min(list.length - 1, Math.max(0, at + by))]

  return next === undefined ? null : next.id
}

export const groups = (items: ReadonlyArray<Item>): ReadonlyArray<NodeName> => [
  ...new Set(items.map((item) => item.slice))
]

const minutesAgo = (now: DateTime.Utc, at: DateTime.Utc): number =>
  Math.max(0, Math.floor((now.epochMilliseconds - at.epochMilliseconds) / 60_000))

export const shortAgo = (now: DateTime.Utc, at: DateTime.Utc): string => {
  const minutes = minutesAgo(now, at)

  if (minutes < 1) return "now"

  if (minutes < 60) return `${minutes}m`

  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`

  return `${Math.floor(minutes / 1440)}d`
}

export const inAnHour = (now: DateTime.Utc): DateTime.Utc => DateTime.add(now, { hours: 1 })

export const tomorrowAtNine = (now: DateTime.Zoned): DateTime.Utc =>
  DateTime.toUtc(DateTime.setParts(DateTime.add(DateTime.startOf(now, "day"), { days: 1 }), { hour: 9 }))
