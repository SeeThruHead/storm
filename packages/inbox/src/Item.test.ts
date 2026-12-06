import { assert, describe, it } from "@effect/vitest"
import { DateTime, Schema } from "effect"
import { Item, isUnread, tabOf } from "./Item.ts"

const Millis = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 4_102_444_800_000 }))

describe("Item.tabOf", () => {
  it.prop("puts a done item in Done whatever the time", { item: Item, millis: Millis }, ({ item, millis }) => {
    const now = DateTime.makeUnsafe(millis)
    const done = { ...item, state: { _tag: "Done", at: now } } as const

    assert.strictEqual(tabOf(now)(done), "done")
  })

  it.prop(
    "keeps a snoozed item in Snoozed until its time, then brings it back to Open",
    { item: Item, millis: Millis },
    ({ item, millis }) => {
      const now = DateTime.makeUnsafe(millis)
      const until = DateTime.add(now, { minutes: 1 })
      const snoozed = { ...item, state: { _tag: "Snoozed", until } } as const

      assert.strictEqual(tabOf(now)(snoozed), "snoozed")
      assert.strictEqual(tabOf(until)(snoozed), "open")
    }
  )

  it.prop(
    "counts an item unread only while it is unread and in Open",
    { item: Item, millis: Millis },
    ({ item, millis }) => {
      const now = DateTime.makeUnsafe(millis)

      assert.strictEqual(isUnread(now)(item), !item.read && tabOf(now)(item) === "open")
    }
  )
})
