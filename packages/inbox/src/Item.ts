import { Actor } from "@storm/kernel/Actor.ts"
import { InboxItemId, NodeName } from "@storm/kernel/Ids.ts"
import { Ref } from "@storm/kernel/Ref.ts"
import { DateTime, Schema } from "effect"

export const ItemKind = Schema.Literals(["assigned", "mention", "reply", "result", "due", "failed", "ask"])
export type ItemKind = typeof ItemKind.Type

export const Open = Schema.TaggedStruct("Open", {})
export const Snoozed = Schema.TaggedStruct("Snoozed", { until: Schema.DateTimeUtc })
export const Done = Schema.TaggedStruct("Done", { at: Schema.DateTimeUtc })

export const ItemState = Schema.Union([Open, Snoozed, Done]).pipe(Schema.toTaggedUnion("_tag"))
export type ItemState = typeof ItemState.Type

export const Item = Schema.Struct({
  id: InboxItemId,
  kind: ItemKind,
  slice: NodeName,
  from: Actor,
  at: Schema.DateTimeUtc,
  text: Schema.NonEmptyString,
  ref: Ref,
  read: Schema.Boolean,
  state: ItemState
})
export type Item = typeof Item.Type

export const Tab = Schema.Literals(["open", "snoozed", "done"])
export type Tab = typeof Tab.Type

export class InboxItemNotFound extends Schema.TaggedError<InboxItemNotFound, { readonly brand: unique symbol }>()(
  "InboxItemNotFound",
  { item: InboxItemId, message: Schema.String }
) {}

export const tabOf =
  (now: DateTime.Utc) =>
  (item: Item): Tab => {
    switch (item.state._tag) {
      case "Done":
        return "done"
      case "Snoozed":
        return DateTime.isGreaterThan(item.state.until, now) ? "snoozed" : "open"
      case "Open":
        return "open"
    }
  }

export const isUnread =
  (now: DateTime.Utc) =>
  (item: Item): boolean =>
    !item.read && tabOf(now)(item) === "open"

export const newestFirst = (items: ReadonlyArray<Item>): ReadonlyArray<Item> =>
  items.toSorted((left, right) => right.at.epochMilliseconds - left.at.epochMilliseconds)
