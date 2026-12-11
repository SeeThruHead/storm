import { Actor } from "@storm/kernel/Actor.ts"
import { assert, describe, it } from "@effect/vitest"
import { InboxItemId } from "@storm/kernel/Ids.ts"
import { DateTime, Duration, Effect, Fiber, Layer, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { TestClock } from "effect/testing"
import * as Fake from "./Fake.ts"
import { Inbox } from "./Inbox.ts"
import { isUnread, tabOf } from "./Item.ts"

const fake = Fake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto))

const first = Effect.flatMap(
  Inbox.use((inbox) => inbox.items),
  (items) => Effect.fromNullishOr(items[0])
)

describe("the Inbox fake", () => {
  it.effect("serves mockup-4's items newest first, all open and unread", () =>
    Effect.gen(function* () {
      const items = yield* Inbox.use((inbox) => inbox.items)
      const now = yield* DateTime.now

      assert.strictEqual(items.length, 10)
      assert.strictEqual(items[0]?.text, "The slice sidebar is running on :5173; screenshot in the PM chat.")
      assert.deepStrictEqual(
        items.filter((item) => !Actor.isAnyOf(["Node"])(item.from)).map((item) => [item.kind, item.from._tag]),
        [
          ["failed", "System"],
          ["due", "System"],
          ["reply", "Person"],
          ["mention", "Person"]
        ]
      )
      assert.isTrue(items.every(isUnread(now)))
    }).pipe(Effect.provide(fake))
  )

  it.effect("reads, finishes and snoozes items, and a snooze runs out on the clock", () =>
    Effect.gen(function* () {
      const inbox = yield* Inbox
      const item = yield* first
      const now = yield* DateTime.now

      const read = yield* inbox.markRead(item.id)
      const snoozed = yield* inbox.snooze(item.id, DateTime.add(now, { hours: 1 }))
      const stillNow = yield* DateTime.now
      const whileSnoozed = tabOf(stillNow)(snoozed)
      yield* TestClock.adjust(Duration.hours(1))
      const later = yield* DateTime.now
      const done = yield* inbox.markDone(item.id)
      const reopened = yield* inbox.reopen(item.id)

      assert.isTrue(read.read)
      assert.strictEqual(whileSnoozed, "snoozed")
      assert.strictEqual(tabOf(later)(snoozed), "open")
      assert.strictEqual(tabOf(later)(done), "done")
      assert.strictEqual(tabOf(later)(reopened), "open")
    }).pipe(Effect.provide(fake))
  )

  it.effect("tells watchers when an agent's result arrives", () =>
    Effect.gen(function* () {
      const inbox = yield* Inbox
      const watching = yield* inbox.itemsLive.pipe(Stream.take(2), Stream.runCollect, Effect.forkChild)

      yield* TestClock.adjust(Fake.resultArrives)
      const collected = yield* Fiber.join(watching)
      const seen = Array.from(collected)

      assert.deepStrictEqual(
        seen.map((items) => items.length),
        [10, 11]
      )
      assert.strictEqual(seen[1]?.[0]?.text, "PR 213 merged; ST-134 is done.")
    }).pipe(Effect.provide(fake))
  )

  it.effect("refuses an item it does not have", () =>
    Effect.gen(function* () {
      const inbox = yield* Inbox
      const missing = yield* Effect.flip(inbox.markRead(InboxItemId.make("01890000-0000-7000-8000-000000000000")))

      assert.strictEqual(missing._tag, "InboxItemNotFound")
    }).pipe(Effect.provide(fake))
  )
})
