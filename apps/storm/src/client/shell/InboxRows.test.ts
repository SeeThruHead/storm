import { assert, describe, it } from "@effect/vitest"
import { Item } from "@storm/inbox/Item.ts"
import { DateTime, Schema } from "effect"
import { InboxReading, current, moved, shown, tomorrowAtNine, unread } from "./InboxRows.ts"

const now = DateTime.makeUnsafe("2026-12-06T12:00:00Z")

const Items = Schema.Array(Item).check(Schema.isMaxLength(15))

describe("InboxRows", () => {
  it.prop(
    "the three tabs split the items with nothing lost or shown twice",
    { items: Items, group: InboxReading.fields.group },
    ({ items, group }) => {
      const tabbed = (["open", "snoozed", "done"] as const).flatMap((tab) =>
        shown({ tab, group, selected: null }, now, items)
      )

      const inGroup = items.filter((item) => group === null || item.slice === group)

      assert.strictEqual(tabbed.length, inGroup.length)
      assert.strictEqual(new Set(tabbed).size, inGroup.length)
    }
  )

  it.prop("the unread count is the unread items in Open", { items: Items }, ({ items }) => {
    const open = shown({ tab: "open", group: null, selected: null }, now, items)

    assert.strictEqual(unread(now, items), open.filter((item) => !item.read).length)
  })

  it.prop(
    "moving stays on the list and lands next to where it was",
    { items: Items, by: Schema.Literals([-1, 1]) },
    ({ items, by }) => {
      const reading: InboxReading = { tab: "open", group: null, selected: null }
      const list = shown(reading, now, items)
      const next = moved(reading, list, by)
      const from = list.findIndex((item) => item.id === current(reading, list)?.id)
      const to = list.findIndex((item) => item.id === next)

      assert.strictEqual(next === null, list.length === 0)
      assert.isAtMost(Math.abs(to - from), 1)
    }
  )

  it("snoozing until tomorrow lands at 9:00 in Shane's own time zone", () => {
    const evening = DateTime.makeZonedUnsafe("2026-12-06T22:30:00-05:00", { timeZone: "America/Toronto" })

    assert.strictEqual(DateTime.formatIso(tomorrowAtNine(evening)), "2026-12-07T14:00:00.000Z")
  })
})
