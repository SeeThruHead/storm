import { assert, describe, it } from "@effect/vitest"
import { NodeActor } from "@storm/kernel/Actor.ts"
import { ActionKey, NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Duration, Schema } from "effect"
import * as Outbox from "./Outbox.ts"

const Items = Schema.Array(Outbox.Pending)

const Step = Schema.Union([
  Schema.TaggedStruct("Sending", { at: Schema.Int }),
  Schema.TaggedStruct("Unreached", { at: Schema.Int }),
  Schema.TaggedStruct("Refused", { at: Schema.Int }),
  Schema.TaggedStruct("Retried", { at: Schema.Int })
])
type Step = typeof Step.Type

const now = DateTime.makeUnsafe(0)

const far = DateTime.makeUnsafe(8_640_000_000_000_000)

const keyAt = (outbox: Outbox.Outbox, at: number) => outbox[Math.abs(at) % Math.max(outbox.length, 1)]?.key

const stepped = (outbox: Outbox.Outbox, step: Step): Outbox.Outbox => {
  const key = keyAt(outbox, step.at)
  if (key === undefined) return outbox
  if (step._tag === "Sending") return Outbox.sending(outbox, key)
  if (step._tag === "Unreached") return Outbox.unreached(outbox, key, now)
  if (step._tag === "Refused") return Outbox.refused(outbox, key, "no")
  return Outbox.retried(outbox, key)
}

const keysOf = (outbox: Outbox.Outbox): ReadonlyArray<string> => outbox.map((item) => item.key).toSorted()

const shane = NodeActor.make({ node: NodeName.make("shane") })

const agent = NodeActor.make({ node: NodeName.make("storm-pm") })

const key = (n: number) => Schema.decodeSync(ActionKey)(`0190a000-0000-7000-8000-${String(n).padStart(12, "0")}`)

const pending = (n: number, overrides: Partial<Outbox.Pending> = {}): Outbox.Pending => ({
  key: key(n),
  actor: shane,
  action: { _tag: "SetPreferences", payload: { preferences: { theme: n % 2 === 0 ? "dark" : "light" } } },
  made: now,
  state: { _tag: "Queued" },
  ...overrides
})

describe("the outbox", () => {
  it.prop(
    "an action not safe to repeat that loses its answer is never sent again on its own: it waits as not confirmed",
    { item: Outbox.Pending, tries: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 5 })) },
    ({ item, tries }) => {
      if (Outbox.repeatsSafely[item.action._tag]) return
      const start: Outbox.Outbox = [{ ...item, state: { _tag: "Sending" } }]
      const lost = Array.from({ length: tries }, () => item.key).reduce(
        (before, itemKey) => Outbox.unreached(before, itemKey, now),
        start
      )
      const reloaded = Outbox.resumed(start)

      assert.strictEqual(lost[0]?.state._tag, "Unconfirmed")
      assert.strictEqual(reloaded[0]?.state._tag, "Unconfirmed")
      assert.deepStrictEqual(Outbox.ready(lost, item.actor, far), [])
      assert.deepStrictEqual(Outbox.ready(reloaded, item.actor, far), [])
      assert.strictEqual(Outbox.ready(Outbox.retried(lost, item.key), item.actor, now)[0]?.key, item.key)
    }
  )

  it.prop(
    "an action safe to repeat that was on its way when the page went away is sent again after the reload",
    { item: Outbox.Pending },
    ({ item }) => {
      if (!Outbox.repeatsSafely[item.action._tag]) return
      const reloaded = Outbox.resumed([{ ...item, state: { _tag: "Sending" } }])

      assert.strictEqual(reloaded[0]?.state._tag, "Queued")
    }
  )

  it.prop(
    "nothing is sent on its own once it is a week old: it fails and waits for someone to retry or discard it",
    { item: Outbox.Pending, extra: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 })) },
    ({ item, extra }) => {
      const queued: Outbox.Outbox = [{ ...item, made: now, state: { _tag: "Queued" } }]
      const weekLater = DateTime.addDuration(now, Duration.sum(Outbox.confirmWithin, Duration.millis(extra)))
      const justInside = DateTime.addDuration(now, Duration.subtract(Outbox.confirmWithin, Duration.millis(1)))

      assert.strictEqual(Outbox.expired(queued, weekLater)[0]?.state._tag, "Failed")
      assert.strictEqual(Outbox.expired(queued, justInside), queued)
    }
  )

  it.prop(
    "nothing leaves the outbox unless it is settled: sending, failing to reach, refusals and retries keep every item",
    { items: Items, steps: Schema.Array(Step) },
    ({ items, steps }) => {
      const outbox = Array.from(new Map(items.map((item) => [item.key, item])).values())
      const after = steps.reduce(stepped, outbox)

      assert.deepStrictEqual(keysOf(after), keysOf(outbox))
    }
  )

  it.prop(
    "at most one item per lane is ready, it is the signed-in actor's, and it is the first in its lane that hasn't failed",
    { items: Items },
    ({ items }) => {
      const outbox = Array.from(new Map(items.map((item) => [item.key, item])).values())
      const actor = outbox[0]?.actor ?? shane
      const due = Outbox.ready(outbox, actor, DateTime.makeUnsafe(8_640_000_000_000_000))
      const lanes = due.map((item) => Outbox.laneOf(item.action))

      assert.strictEqual(new Set(lanes).size, lanes.length)
      due.forEach((item) => {
        const lane = Outbox.mine(outbox, actor).filter(
          (other) => Outbox.laneOf(other.action) === Outbox.laneOf(item.action) && other.state._tag !== "Failed"
        )
        assert.strictEqual(Outbox.actorKey(item.actor), Outbox.actorKey(actor))
        assert.strictEqual(lane[0]?.key, item.key)
      })
    }
  )

  it.prop("a refused item is never sent again until someone retries it", { items: Items }, ({ items }) => {
    const refusedAll = items.reduce((outbox, item) => Outbox.refused(outbox, item.key, "no"), items)

    assert.deepStrictEqual(Outbox.ready(refusedAll, items[0]?.actor ?? shane, now), [])
  })

  it.prop(
    "an action safe to repeat that can't reach the server keeps its key and waits longer each time, never more than the longest wait",
    { item: Outbox.Pending, tries: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 40 })) },
    ({ item, tries }) => {
      if (!Outbox.repeatsSafely[item.action._tag]) return
      const start: Outbox.Outbox = [{ ...item, state: { _tag: "Queued" } }]
      const outbox = Array.from({ length: tries }, () => item.key).reduce(
        (before, itemKey) => Outbox.unreached(before, itemKey, now),
        start
      )
      const state = outbox[0]?.state

      assert.strictEqual(outbox[0]?.key, item.key)
      assert.deepStrictEqual(outbox[0]?.action, item.action)
      assert.strictEqual(state?._tag === "Waiting" ? state.tries : 0, tries)
      assert.isTrue(Duration.isLessThanOrEqualTo(Outbox.waitAfter(tries), Outbox.longestWait))
      assert.isTrue(Duration.isLessThanOrEqualTo(Outbox.waitAfter(tries - 1), Outbox.waitAfter(tries)))
    }
  )

  it.prop("an item saved and read back is the same item", { item: Outbox.Pending }, ({ item }) => {
    const json = Schema.encodeSync(Outbox.Saved)(item)

    const back = Schema.decodeSync(Outbox.Saved)(json)

    assert.strictEqual(Schema.encodeSync(Outbox.Saved)(back), json)
    assert.strictEqual(back.key, item.key)
    assert.strictEqual(DateTime.toEpochMillis(back.made), DateTime.toEpochMillis(item.made))
  })

  it("a newer settings change replaces the unsent ones before it, but never one already on its way", () => {
    const outbox = [pending(1, { state: { _tag: "Sending" } }), pending(2), pending(3, { actor: agent })]
    const after = Outbox.queued(outbox, pending(4))

    assert.deepStrictEqual(keysOf(after), keysOf([pending(1), pending(3), pending(4)]))
  })

  it("an item another actor queued is neither shown nor sent for the signed-in actor", () => {
    const outbox = [pending(1, { actor: agent })]

    assert.deepStrictEqual(Outbox.mine(outbox, shane), [])
    assert.deepStrictEqual(Outbox.ready(outbox, shane, now), [])
  })
})
