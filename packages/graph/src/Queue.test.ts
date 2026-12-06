import { assert, describe, it } from "@effect/vitest"
import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Option, Schema } from "effect"
import type { Flow } from "./Flow.ts"
import { entriesIn, next, step } from "./Queue.ts"
import type { Queues } from "./Queue.ts"

const queue = NodeName.make("tickets")
const worker = NodeName.make("worker")
const at = DateTime.makeUnsafe(0)

const enqueued = (id: MessageId): Flow => ({ _tag: "ItemEnqueued", at, queue, item: `item ${id}`, id })
const taken = (id: MessageId): Flow => ({ _tag: "ItemTaken", at, queue, by: worker, item: `item ${id}`, id })

const drain = (queues: Queues): ReadonlyArray<MessageId> =>
  Option.match(next(queues, queue), {
    onNone: () => [],
    onSome: (item) => [item.id, ...drain(step(queues, taken(item.id)))]
  })

const Ids = Schema.Array(MessageId)

describe("Queue.step", () => {
  it.prop("hands items out in the order they were enqueued, each exactly once", { ids: Ids }, ({ ids }) => {
    const distinct = [...new Set(ids)]
    const filled = distinct.map(enqueued).reduce(step, {})

    assert.deepStrictEqual(drain(filled), distinct)
  })

  it.prop("enqueuing the same item again changes nothing", { ids: Ids }, ({ ids }) => {
    const once = ids.map(enqueued).reduce(step, {})
    const twice = [...ids, ...ids].map(enqueued).reduce(step, {})

    assert.deepStrictEqual(twice, once)
  })

  it.prop("a taken item is never handed out again", { ids: Ids }, ({ ids }) => {
    const filled = ids.map(enqueued).reduce(step, {})
    const emptied = ids.map(taken).reduce(step, filled)

    assert.isTrue(Option.isNone(next(emptied, queue)))
  })
})

describe("Queue held items", () => {
  it.prop("a taken item stays in the queue, held by its taker, never gone", { ids: Ids }, ({ ids }) => {
    const distinct = [...new Set(ids)]
    const filled = distinct.map(enqueued).reduce(step, {})
    const emptied = distinct.map(taken).reduce(step, filled)

    assert.deepStrictEqual(
      entriesIn(emptied, queue).map((entry) => [entry._tag, entry.item.id]),
      distinct.map((id) => ["Held", id])
    )
    assert.isTrue(entriesIn(emptied, queue).every((entry) => entry._tag === "Held" && entry.by === worker))
  })

  it.prop("taking an item again keeps its first taker", { ids: Ids }, ({ ids }) => {
    const filled = ids.map(enqueued).reduce(step, {})
    const once = ids.map(taken).reduce(step, filled)
    const again = ids
      .map((id): Flow => ({ _tag: "ItemTaken", at, queue, by: NodeName.make("other"), item: `item ${id}`, id }))
      .reduce(step, once)

    assert.deepStrictEqual(again, once)
  })
})
