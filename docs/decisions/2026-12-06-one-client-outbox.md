# One client outbox for every user action

- Date: 2026-12-06
- Who: storm-worker-foundation, plan approved by storm-lead (sto-5ka4)

## Decision

Every action a person takes in the browser that changes something on the server goes through one outbox in the client: chat sends, opening and closing panes, settings, inbox marks and snoozes, and answers to questions. The command saves the action to the browser's storage first, then the outbox sends it, retries it when Storm can't be reached, and shows it failed, with Retry and Discard, when Storm refuses it. Nothing is dropped behind an `Effect.ignore`.

- Each item carries an `ActionKey` (UUIDv7) made when it is queued. A retry sends the same key. Once the server accepts keys once (sto-1oyj), a retry can never be done twice.
- Items live in `localStorage` under `storm-outbox/<actor>/<key>`, one slot per item. The actor comes from the server (`WhoAmI`, answered from the caller's own token), never from storage. On load, only the signed-in actor's items are read, and an item is used only if both its slot and its own `actor` field name that actor. Items another actor queued stay untouched until that actor signs in again.
- Actions in one lane go in order: a window's messages, terminal panes, settings, one question, one inbox item. Separate lanes don't wait on each other. A newer settings change replaces earlier unsent ones (the last one wins), but never one already on its way.
- One tab per actor sends, chosen with a Web Lock. The other tabs follow storage events and show the same outbox. An item left `Sending` by a tab that went away goes back to `Queued` when the next tab takes the lock.
- A transport failure (`RpcClientError`, or a defect) can mean the request never arrived, or that it arrived and only the answer was lost. Until the server accepts each key once (sto-1oyj), only actions that are safe to repeat are retried on their own: settings, inbox marks and snoozes, and closing a pane. They wait and retry, from 500 ms doubling up to 30 s. A chat send, opening a pane and answering a question go to "not confirmed" instead, with Retry and Discard, because doing them twice is worse than asking. The same applies to one left on its way by a page that went away. `repeatsSafely` in `Outbox.ts` holds one flag per action kind, so sto-1oyj turns each one on as its key lands.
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
