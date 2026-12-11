import { assert, describe, it } from "@effect/vitest"
import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Option, Schema } from "effect"
import { Flow } from "./Flow.ts"
import { Entry, entriesIn, gone, holdOf, next, step } from "./Queue.ts"
import type { LeaseTerm } from "./Queue.ts"
import { Queues } from "./Queue.ts"

const sameQueues = Schema.toEquivalence(Queues)

const queue = NodeName.make("tickets")
const worker = NodeName.make("worker")
const at = DateTime.makeUnsafe(0)

const enqueued = (id: MessageId): Flow => Flow.cases.ItemEnqueued.make({ at, queue, item: `item ${id}`, id })
const taken = (id: MessageId): Flow => Flow.cases.ItemTaken.make({ at, queue, by: worker, item: `item ${id}`, id })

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
    assert.isTrue(entriesIn(emptied, queue).every((entry) => Entry.isAnyOf(["Held"])(entry) && entry.by === worker))
  })

  it.prop("taking an item again keeps its first taker", { ids: Ids }, ({ ids }) => {
    const filled = ids.map(enqueued).reduce(step, {})
    const once = ids.map(taken).reduce(step, filled)

    const again = ids
      .map((id): Flow => Flow.cases.ItemTaken.make({ at, queue, by: NodeName.make("other"), item: `item ${id}`, id }))
      .reduce(step, once)

    assert.deepStrictEqual(again, once)
  })
})

const released = (id: MessageId, holder: NodeName = worker): Flow =>
  Flow.cases.ItemReleased.make({
    at,
    queue,
    holder,
    by: holder,
    item: `item ${id}`,
    id
  })

const pool = [
  MessageId.make("01a24b5b-0000-7000-8000-000000000001"),
  MessageId.make("01a24b5b-0000-7000-8000-000000000002"),
  MessageId.make("01a24b5b-0000-7000-8000-000000000003")
] as const

const takers = [NodeName.make("worker-1"), NodeName.make("worker-2")] as const

const idAt = (slot: 0 | 1 | 2): MessageId => pool[slot]

const takerAt = (slot: 0 | 1): NodeName => takers[slot]

const Slot = Schema.Literals([0, 1, 2])
const Taker = Schema.Literals([0, 1])

const Op = Schema.Union([
  Schema.TaggedStruct("Enqueue", { item: Slot }),
  Schema.TaggedStruct("Take", { by: Taker }),
  Schema.TaggedStruct("Release", { item: Slot, by: Taker }),
  Schema.TaggedStruct("Remove", { by: Taker }),
  Schema.TaggedStruct("Renew", { item: Slot, by: Taker }),
  Schema.TaggedStruct("Lapse", { item: Slot, stale: Schema.Boolean })
]).pipe(Schema.toTaggedUnion("_tag"))

type Op = typeof Op.Type

type Run = {
  readonly queues: Queues
  readonly takes: Readonly<Record<string, number>>
  readonly releases: Readonly<Record<string, number>>
  readonly enqueued: ReadonlyArray<MessageId>
  readonly takenWhileHeld: boolean
  readonly staleLapseChanged: boolean
}

const counted = (counts: Readonly<Record<string, number>>, ids: ReadonlyArray<MessageId>) =>
  ids.reduce((all, id) => ({ ...all, [id]: (all[id] ?? 0) + 1 }), counts)

const heldIds = (queues: Queues, by: NodeName): ReadonlyArray<MessageId> =>
  entriesIn(queues, queue).flatMap((entry) =>
    Entry.isAnyOf(["Held"])(entry) && entry.by === by ? [entry.item.id] : []
  )

const isHeld = (queues: Queues, id: MessageId): boolean =>
  entriesIn(queues, queue).some((entry) => Entry.isAnyOf(["Held"])(entry) && entry.item.id === id)

const taking = (run: Run, by: NodeName): Run =>
  Option.match(next(run.queues, queue), {
    onNone: () => run,
    onSome: (item) => ({
      ...run,
      queues: step(
        run.queues,
        Flow.cases.ItemTaken.make({ at, queue, by, item: item.text, id: item.id, until: later })
      ),
      takes: counted(run.takes, [item.id]),
      takenWhileHeld: run.takenWhileHeld || isHeld(run.queues, item.id)
    })
  })

const later = DateTime.makeUnsafe(60_000)

const termOf = (queues: Queues, id: MessageId): Option.Option<LeaseTerm> =>
  Option.fromNullishOr(
    entriesIn(queues, queue).flatMap((entry) =>
      Entry.isAnyOf(["Held"])(entry) && entry.item.id === id && entry.lease ? [entry.lease] : []
    )[0]
  )

const renewing = (run: Run, id: MessageId, by: NodeName): Run => {
  const until = DateTime.add(
    Option.getOrElse(
      Option.map(termOf(run.queues, id), (term) => term.until),
      () => later
    ),
    { minutes: 1 }
  )

  return {
    ...run,
    queues: step(run.queues, Flow.cases.ItemRenewed.make({ at, queue, holder: by, item: `item ${id}`, id, until }))
  }
}

const lapsing = (run: Run, id: MessageId, stale: boolean): Run =>
  Option.match(Option.all([holdOf(run.queues, queue, id), termOf(run.queues, id)]), {
    onNone: () => run,
    onSome: ([hold, term]) => {
      const lapsed = stale ? DateTime.subtract(term.until, { minutes: 1 }) : term.until

      const after = step(
        run.queues,
        Flow.cases.ItemReleased.make({
          at,
          queue,
          holder: hold.holder,
          by: queue,
          item: hold.item.text,
          id,
          lapsed
        })
      )

      return {
        ...run,
        queues: after,
        releases: counted(run.releases, stale ? [] : [id]),
        staleLapseChanged: run.staleLapseChanged || (stale && !sameQueues(after, run.queues))
      }
    }
  })

const enqueuing = (run: Run, id: MessageId): Run => {
  const known = run.enqueued.includes(id) ? run.enqueued : [...run.enqueued, id]

  return { ...run, queues: step(run.queues, enqueued(id)), enqueued: known }
}

const releasing = (run: Run, id: MessageId, by: NodeName): Run => {
  const effective = Option.exists(holdOf(run.queues, queue, id), (hold) => hold.holder === by)

  return {
    ...run,
    queues: step(run.queues, released(id, by)),
    releases: counted(run.releases, effective ? [id] : [])
  }
}

const removing = (run: Run, by: NodeName): Run => ({
  ...run,
  queues: gone(run.queues, by),
  releases: counted(run.releases, heldIds(run.queues, by))
})

const played = (run: Run, op: Op): Run =>
  Op.match(op, {
    Enqueue: (enqueue) => enqueuing(run, idAt(enqueue.item)),
    Take: (take) => taking(run, takerAt(take.by)),
    Renew: (renew) => renewing(run, idAt(renew.item), takerAt(renew.by)),
    Lapse: (lapse) => lapsing(run, idAt(lapse.item), lapse.stale),
    Release: (release) => releasing(run, idAt(release.item), takerAt(release.by)),
    Remove: (remove) => removing(run, takerAt(remove.by))
  })

const fresh: Run = {
  queues: {},
  takes: {},
  releases: {},
  enqueued: [],
  takenWhileHeld: false,
  staleLapseChanged: false
}

const prefixes = (ops: ReadonlyArray<Op>): ReadonlyArray<Run> =>
  ops.reduce<ReadonlyArray<Run>>((runs, op) => [...runs, played(runs.at(-1) ?? fresh, op)], [fresh])

const keepsEveryItemOnce = (run: Run): boolean =>
  run.enqueued.every((id) => entriesIn(run.queues, queue).filter((entry) => entry.item.id === id).length === 1)

const handsEachHoldOutOnce = (run: Run): boolean =>
  run.enqueued.every((id) => (run.takes[id] ?? 0) - (run.releases[id] ?? 0) === (isHeld(run.queues, id) ? 1 : 0))

describe("Queue releases", () => {
  it("a released item goes back to its place, ahead of items enqueued after it", () => {
    const [first, second, third] = pool
    const filled = [first, second, third].map(enqueued).reduce(step, {})
    const backAgain = [taken(first), released(first)].reduce(step, filled)

    assert.deepStrictEqual(drain(backAgain), [first, second, third])
  })

  it("a release naming anyone but the holder changes nothing", () => {
    const [first] = pool
    const held = [enqueued(first), taken(first)].reduce(step, {})
    const after = step(held, released(first, NodeName.make("someone-else")))

    assert.deepStrictEqual(after, held)
  })

  it("a node that is gone holds nothing: everything it held is waiting again, in place", () => {
    const [first, second, third] = pool
    const filled = [first, second, third].map(enqueued).reduce(step, {})
    const held = [taken(first), taken(third)].reduce(step, filled)

    assert.deepStrictEqual(drain(gone(held, worker)), [first, second, third])
  })

  it.prop(
    "across any takes, releases, removals, renewals and lapses no item is lost, held twice, or handed out while held, and a stale lapse changes nothing",
    { ops: Schema.Array(Op) },
    ({ ops }) => {
      const runs = prefixes(ops)

      assert.isTrue(runs.every(keepsEveryItemOnce))
      assert.isTrue(runs.every(handsEachHoldOutOnce))
      assert.isFalse(runs.some((run) => run.takenWhileHeld))
      assert.isFalse(runs.some((run) => run.staleLapseChanged))
    }
  )
})
