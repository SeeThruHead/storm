import { assert, describe, it } from "@effect/vitest"
import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, HashMap, Schema } from "effect"
import { type Progress, firstLook, halfway, nextLook, renewedUntil, verdict } from "./Lease.ts"
import type { Leased } from "./Queue.ts"

const holder = NodeName.make("worker")
const minute = 60_000

const leasedFor = (since: number, length: number): Leased => ({
  queue: NodeName.make("tickets"),
  item: { id: MessageId.make("01a24b5b-0000-7000-8000-000000000001"), text: "a ticket", at: DateTime.makeUnsafe(0) },
  holder,
  term: { since: DateTime.makeUnsafe(since), until: DateTime.makeUnsafe(since + length) }
})

const progressAt = (moment: number | undefined): Progress =>
  moment === undefined ? HashMap.empty() : HashMap.make([holder, DateTime.makeUnsafe(moment)])

const Minutes = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 120 }))
const Length = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 60 }))
const Last = Schema.optionalKey(Minutes)

const at = (minutes: number) => DateTime.makeUnsafe(minutes * minute)

describe("Lease.verdict", () => {
  it.prop(
    "never takes an item back before its lease runs out",
    { since: Minutes, length: Length, now: Minutes, last: Last },
    ({ since, length, now, last }) => {
      const leased = leasedFor(since * minute, length * minute)
      const decided = verdict(leased, progressAt(last === undefined ? undefined : last * minute), at(now))

      assert.isFalse(decided === "lapse" && now < since + length)
    }
  )

  it.prop(
    "renews only a holder that has written something since the lease began, and only from halfway",
    { since: Minutes, length: Length, now: Minutes, last: Last },
    ({ since, length, now, last }) => {
      const leased = leasedFor(since * minute, length * minute)
      const decided = verdict(leased, progressAt(last === undefined ? undefined : last * minute), at(now))
      const progressed = last !== undefined && last > since

      assert.isFalse(decided === "renew" && !progressed)
      assert.isFalse(decided !== "wait" && DateTime.isLessThan(at(now), halfway(leased.term)))
    }
  )

  it.prop(
    "a holder silent for a whole lease always loses the item once it runs out",
    { since: Minutes, length: Length, after: Minutes },
    ({ since, length, after }) => {
      const leased = leasedFor(since * minute, length * minute)

      assert.strictEqual(verdict(leased, progressAt(since * minute), at(since + length + after)), "lapse")
    }
  )

  it("a renewal keeps the lease's length, counted from now", () => {
    const leased = leasedFor(0, 10 * minute)

    assert.isTrue(DateTime.Equivalence(renewedUntil(leased.term, at(6)), at(16)))
  })
})

describe("Lease.nextLook", () => {
  it.prop(
    "is never before now unless the lease is already over",
    { since: Minutes, length: Length, now: Minutes },
    ({ since, length, now }) => {
      const leased = leasedFor(since * minute, length * minute)
      const look = nextLook(leased, at(now))

      assert.isTrue(DateTime.isGreaterThanOrEqualTo(look, at(now)) || now >= since + length)
    }
  )

  it("looks at the soonest lease first", () => {
    const soon = leasedFor(0, 4 * minute)
    const later = leasedFor(0, 20 * minute)

    assert.deepStrictEqual(firstLook([later, soon], at(1)), firstLook([soon], at(1)))
  })
})
