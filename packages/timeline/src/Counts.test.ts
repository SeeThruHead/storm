import { assert, describe, it } from "@effect/vitest"
import { HashMap, Option, Schema } from "effect"
import { Counts, combine, countKey, empty, one, quarter, quarterStart, rekeyed, since } from "./Counts.ts"
import type { CountKey } from "./Counts.ts"

const Counted = Schema.Struct({
  at: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3 * 24 * 60 * 60_000 })),
  kind: Schema.Literals(["message.sent", "decision", "deploy"]),
  actor: Schema.Literals(["storm-lead", "storm-pm", "shane"]),
  place: Schema.Literals(["storm", "homelab"])
})

type Counted = typeof Counted.Type

const oneOf = (counted: Counted): Counts => one(counted.at, countKey(counted.kind, counted.actor, counted.place))

const folded = (items: ReadonlyArray<Counted>): Counts => items.map(oneOf).reduce(combine, empty)

const tallyShape = (tally: HashMap.HashMap<CountKey, number>) =>
  Array.from(tally).toSorted(([left], [right]) => left.localeCompare(right))

const bucketsShape = (buckets: HashMap.HashMap<number, HashMap.HashMap<CountKey, number>>) =>
  Array.from(buckets)
    .toSorted(([left], [right]) => left - right)
    .map(([bucket, tally]) => [bucket, tallyShape(tally)] as const)

const shape = (counts: Counts) => ({
  total: tallyShape(counts.total),

  quarters: bucketsShape(counts.quarters),
  newest: counts.newest
})

const Items = Schema.Array(Counted)

const sum = (tally: HashMap.HashMap<CountKey, number>): number =>
  Array.from(HashMap.values(tally)).reduce((a, b) => a + b, 0)

const batched = (items: ReadonlyArray<Counted>, cuts: ReadonlyArray<number>): ReadonlyArray<ReadonlyArray<Counted>> => {
  const points = [...new Set(cuts.map((cut) => cut % (items.length + 1)))].toSorted((left, right) => left - right)
  const bounds = [0, ...points, items.length]

  return bounds.slice(1).map((end, index) => items.slice(bounds[index], end))
}

describe("Counts", () => {
  it.prop(
    "folding in any batching equals counting the whole list",
    { items: Items, cuts: Schema.Array(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))) },
    ({ items, cuts }) => {
      const inBatches = batched(items, cuts).map(folded).reduce(combine, empty)

      assert.deepStrictEqual(shape(inBatches), shape(folded(items)))
    }
  )

  it.prop("combining is associative and empty changes nothing", { a: Items, b: Items, c: Items }, ({ a, b, c }) => {
    const [x, y, z] = [folded(a), folded(b), folded(c)]

    assert.deepStrictEqual(shape(combine(combine(x, y), z)), shape(combine(x, combine(y, z))))
    assert.deepStrictEqual(shape(combine(empty, x)), shape(x))
    assert.deepStrictEqual(shape(combine(x, empty)), shape(x))
  })

  it.prop("the total counts every item, and rekeying keeps the total", { items: Items }, ({ items }) => {
    const counts = folded(items)
    const byActor = rekeyed(counts, (key) => countKey("any", key.split("\u001f")[1] ?? "", "any"))

    assert.strictEqual(sum(counts.total), items.length)
    assert.strictEqual(sum(byActor.total), items.length)
  })

  it.prop(
    "since any quarter-hour boundary in the last day, it counts exactly the items after it",
    { items: Items, back: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 95 })) },
    ({ items, back }) => {
      const counts = folded(items)
      const from = quarterStart(counts.newest) - back * quarter
      const inside = items.filter((item) => item.at >= from)
      const tally = since(counts, Option.some(from))

      assert.strictEqual(
        Array.from(HashMap.values(tally)).reduce((a, b) => a + b, 0),
        inside.length
      )
    }
  )

  it("survives its JSON encoding", () => {
    const counts = folded([
      { at: 60_000, kind: "decision", actor: "storm-lead", place: "storm" },
      { at: 120_000, kind: "deploy", actor: "shane", place: "homelab" }
    ])

    const codec = Schema.toCodecJson(Counts)
    const back = Schema.decodeSync(codec)(Schema.encodeSync(codec)(counts))

    assert.deepStrictEqual(shape(back), shape(counts))
  })
})
