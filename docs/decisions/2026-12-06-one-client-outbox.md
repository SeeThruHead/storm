# One client outbox for every user action

- Date: 2026-12-06
- Who: storm-worker-foundation, plan approved by storm-lead (sto-5ka4)

## Decision

Every action a person takes in the browser that changes something on the server goes through one outbox in the client: chat sends, opening and closing panes, settings, inbox marks and snoozes, answers to questions, and marks on Timeline events. The command saves the action to the browser's storage first, then the outbox sends it, retries it when Storm can't be reached, and shows it failed, with Retry and Discard, when Storm refuses it. Nothing is dropped behind an `Effect.ignore`.

- Each item carries an `ActionKey` (UUIDv7) made when it is queued. A retry sends the same key, and the server does each key at most once (sto-1oyj).
- Items live in `localStorage` under `storm-outbox/<actor>/<key>`, one slot per item. The actor comes from the server (`WhoAmI`, answered from the caller's own token), never from storage. On load, only the signed-in actor's items are read, and an item is used only if both its slot and its own `actor` field name that actor. Items another actor queued stay untouched until that actor signs in again.
- Actions in one lane go in order: a window's messages, terminal panes, settings, one question, one inbox item, one Timeline event. Separate lanes don't wait on each other. A newer settings change replaces earlier unsent ones (the last one wins), but never one already on its way.
- One tab per actor sends, chosen with a Web Lock. The other tabs follow storage events and show the same outbox. An item left `Sending` by a tab that went away goes back to `Queued` when the next tab takes the lock.
- A transport failure (`RpcClientError`, or a defect) can mean the request never arrived, or that it arrived and only the answer was lost. Either way the item waits and is sent again on its own, from 500 ms doubling up to 30 s, and an item left on its way by a page that went away is sent again after the reload. That is safe because every action in the outbox is one of two kinds, declared in one table in `Outbox.ts`:
  - **Keyed**: a chat send, opening a pane, answering a question and marking a Timeline event. The server keeps each key once (sto-1oyj), so a repeat answers with the first result and does nothing. The outbox sends the item's own key with the call (a mark is keyed by its `MarkId`). `keyed(...)` takes only an action whose success carries the server's `KeptOnce` brand, so an unkeyed action can't be declared keyed.
  - **Repeatable**: settings, inbox reads, done, reopen and snooze, and closing a pane. Each sets a value, so doing it again sets the same value. That holds only if an earlier one's retry can't land after a later one on the same thing (a retried done after a reopen would undo the reopen), so each declares its lane (the inbox item, the terminals, the settings singleton) and a lane sends only its oldest item. A property test checks that automatic retries land in queue order within a lane.
  - The table's type demands one entry for every outbox action, so an action can't be added without choosing. One that is neither keyed nor repeatable doesn't belong in the outbox until it gets a state of its own.
- Until sto-5ka4 a send, a pane and an answer that lost their answer waited as "not confirmed". Items a browser saved in that state are read back as queued, so they are sent again with their key.
- A mark stays pending on its button until its fact arrives (up to 5 s after the server's answer), computed from the outbox rather than kept beside it.
- A refusal from the server stops the item until someone retries or discards it.
- Nothing is sent on its own once it is 7 days old: it fails and waits for Retry or Discard. The server keeps keys for 30 days, so a retry can never outlive its key.
- A secret's value is never queued: `StoreSecret` stays a direct call, so its value never reaches the browser's storage. Terminal input stays out of scope (sto-9tv6).
- The command's trace id and span id are kept on the item, so a send is still one trace from the page to the server, across a reload too.

## Why

The list of actions dropped silently showed actions that looked done but were lost: preferences, inbox actions, panes, and answers. Resend had a done-twice gap. One outbox with keys removes both kinds of bug at once, instead of patching each call site. Keeping it per actor stops one person's queued action from being sent under another's token after a sign-in change on the same browser.

## Alternatives

- **Retry inside each command.** Work is lost on reload, every call site handles failure in its own way, and there is no single place to show what is pending.
- **IndexedDB through a library.** Holds more, but every item is a few hundred bytes. `localStorage` is synchronous, and its storage events give cross-tab updates for free.
- **One storage key holding the whole outbox.** Two tabs writing at once would overwrite each other. One slot per item avoids that.
- **Trusting the actor stored with each item.** Anyone who can write to the origin's storage could queue as someone else. Storm's own answer to `WhoAmI` decides instead.
