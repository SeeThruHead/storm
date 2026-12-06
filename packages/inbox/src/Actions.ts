import * as Action from "@storm/framework/Action.ts"
import { InboxItemId } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { InboxItemNotFound, Item } from "./Item.ts"

const one = Schema.Struct({ item: InboxItemId })

export const ListInbox = Action.query("ListInbox", {
  description:
    "Your inbox, newest first: assignments, mentions, replies, agent results, due dates and posts that did not reach their bridge.",
  payload: Schema.Void,
  success: Schema.Array(Item),
  error: Schema.Never
})

export const WatchInbox = Action.stream("WatchInbox", {
  description: "The inbox now, then again each time an item arrives or changes.",
  payload: Schema.Void,
  success: Schema.Array(Item),
  error: Schema.Never
})

export const MarkRead = Action.command("MarkRead", {
  description: "Mark an inbox item read.",
  payload: one,
  success: Item,
  error: InboxItemNotFound
})

export const MarkDone = Action.command("MarkDone", {
  description: "Mark an inbox item done, which moves it to the Done tab.",
  payload: one,
  success: Item,
  error: InboxItemNotFound
})

export const Snooze = Action.command("Snooze", {
  description: "Hide an inbox item until a time; it comes back to Open when that time passes.",
  payload: Schema.Struct({ item: InboxItemId, until: Schema.DateTimeUtc }),
  success: Item,
  error: InboxItemNotFound
})

export const Reopen = Action.command("Reopen", {
  description: "Bring a done or snoozed inbox item back to Open.",
  payload: one,
  success: Item,
  error: InboxItemNotFound
})

export const InboxActions = Action.group(ListInbox, WatchInbox, MarkRead, MarkDone, Snooze, Reopen)
