import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { maxTicks, shownTicks } from "./ticks.ts"

const Count = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 200 }))

const Picks = Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 199 }))).check(
  Schema.isMaxLength(maxTicks - 2)
)

const itemsOf = (count: number) => Array.from({ length: count }, (_, at) => ({ id: `m${at}` }))

const isInOrder = (shown: ReadonlyArray<{ readonly id: string }>, all: ReadonlyArray<{ readonly id: string }>) => {
  const places = shown.map((item) => all.indexOf(item))

  return places.every((place, at) => at === 0 || place > (places[at - 1] ?? -1))
}

describe("rail ticks", () => {
  it.prop(
    "never shows more than the most ticks the rail has room for",
    { count: Count, picks: Picks },
    ({ count, picks }) => {
      const items = itemsOf(count)
      assert.isAtMost(
        shownTicks(
          items,
          picks.map((pick) => `m${pick}`)
        ).length,
        maxTicks
      )
    }
  )

  it.prop("shows every message when they all fit", { count: Count }, ({ count }) => {
    const items = itemsOf(Math.min(count, maxTicks))
    assert.deepStrictEqual(shownTicks(items, []), items)
  })

  it.prop(
    "keeps the first and latest message and every message asked for, in order",
    { count: Count, picks: Picks },
    ({ count, picks }) => {
      const items = itemsOf(count)
      const asked = picks.filter((pick) => pick < count).map((pick) => `m${pick}`)
      const shown = shownTicks(items, asked)
      const ids = shown.map((item) => item.id)
      const must = count === 0 ? asked : [items[0]?.id ?? "", items[count - 1]?.id ?? "", ...asked]
      assert.isTrue(must.every((id) => ids.includes(id)))
      assert.isTrue(isInOrder(shown, items))
    }
  )
})
