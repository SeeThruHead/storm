# The real inbox is a fold over the fact log

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** On the real composition the inbox is a pure fold over the fact log (`apps/storm/src/server/InboxFold.ts`), kept live by `LogInbox`. A message an agent sends to a Window is a result; a message mentioning the window's owner is a mention; a dead letter to or from the window is a failure; an agent's question or secret request is an ask. An item's id is the id of the fact that raised it (an ask's is its entry id), so replaying the log gives the same items. Read, done, snooze and reopen are `inbox.*` facts naming the item. The owner is read from the graph's Window node, never written as a literal.
- **Why:** The page has to show real items on the deployed server, and everything it needs is already in the log. A fold keeps the inbox derived from facts rather than stored beside them, survives a restart for free and is testable as a law. It lives in the app because it reads facts from several contexts (graph flows, the asks in sessions), which a context package may not import.
- **Alternatives:** An inbox table written as events happen (a second copy that can drift from the log); a projection inside `@storm/inbox` (it would have to import the graph and sessions contexts); keeping the fake on the real server (an empty page in production).
