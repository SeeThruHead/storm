import type { InboxItemId } from "@storm/kernel/Ids.ts"
import { Context } from "effect"
import type { DateTime, Effect, Stream } from "effect"
import type { InboxItemNotFound, Item } from "./Item.ts"

export class Inbox extends Context.Service<
  Inbox,
  {
    readonly items: Effect.Effect<ReadonlyArray<Item>>
    readonly itemsLive: Stream.Stream<ReadonlyArray<Item>>
    readonly markRead: (item: InboxItemId) => Effect.Effect<Item, InboxItemNotFound>
    readonly markDone: (item: InboxItemId) => Effect.Effect<Item, InboxItemNotFound>
    readonly snooze: (item: InboxItemId, until: DateTime.Utc) => Effect.Effect<Item, InboxItemNotFound>
    readonly reopen: (item: InboxItemId) => Effect.Effect<Item, InboxItemNotFound>
  }
>()("@storm/inbox/Inbox") {}
