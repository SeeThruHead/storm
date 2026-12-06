import { Effect } from "effect"
import { InboxActions } from "./Actions.ts"
import { Inbox } from "./Inbox.ts"

export const handlers = InboxActions.toLayer(
  Effect.gen(function* () {
    const inbox = yield* Inbox

    return InboxActions.of({
      ListInbox: () => inbox.items,
      WatchInbox: () => inbox.itemsLive,
      MarkRead: ({ item }) => inbox.markRead(item),
      MarkDone: ({ item }) => inbox.markDone(item),
      Snooze: ({ item, until }) => inbox.snooze(item, until),
      Reopen: ({ item }) => inbox.reopen(item)
    })
  })
)
