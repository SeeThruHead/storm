import { assert, describe, it } from "@effect/vitest"
import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Schema } from "effect"
import { Flow } from "./Flow.ts"
import { edgeKey, empty, heldAtMost, recentPasses, step } from "./Pulse.ts"

const Flows = Schema.Array(Flow)

type Sent = Extract<Flow, { readonly _tag: "MessageSent" }>

type Model = { readonly travelling: ReadonlyMap<string, Sent>; readonly arrived: ReadonlyArray<Sent> }

const modelStep = (model: Model, flow: Flow): Model => {
  if (flow._tag === "MessageSent" && flow.id === undefined) return { ...model, arrived: [...model.arrived, flow] }
  if (flow._tag === "MessageSent")
    return { ...model, travelling: new Map([...model.travelling, [flow.id ?? "", flow] as const].slice(-heldAtMost)) }
  if (flow._tag === "NodeDown")
    return {
      ...model,
      travelling: new Map([...model.travelling].filter(([, sent]) => sent.from !== flow.node && sent.to !== flow.node))
    }
  if (flow._tag === "MessageDeadLettered")
    return { ...model, travelling: new Map([...model.travelling].filter(([id]) => id !== flow.id)) }
  if (flow._tag !== "LetterOpened" && flow._tag !== "MessageUndelivered") return model
  const travelling = new Map([...model.travelling].filter(([id]) => id !== flow.id))
  const found = model.travelling.get(flow.id)
  if (flow._tag === "MessageUndelivered" || found === undefined) return { ...model, travelling }

  return { travelling, arrived: [...model.arrived, found] }
}

const arrivals = (flows: ReadonlyArray<Flow>): ReadonlyArray<Sent> =>
  flows.reduce(modelStep, { travelling: new Map(), arrived: [] }).arrived
const idOf = (n: number) => MessageId.make(`019ad3a0-0000-7000-8000-${String(n).padStart(12, "0")}`)

describe("Pulse.step", () => {
  it.prop(
    "counts a message on its edge once it is delivered, and never one that was not",
    { flows: Flows },
    ({ flows }) => {
      const pulse = flows.reduce(step, empty)
      const expected = arrivals(flows).reduce<Record<string, number>>((counts, flow) => {
        const key = edgeKey(flow.from, flow.to, flow.along)

        return { ...counts, [key]: (counts[key] ?? 0) + 1 }
      }, {})

      assert.deepStrictEqual(pulse.sent, expected)
    }
  )

  it.prop("keeps the latest deliveries in order, each once, up to the limit", { flows: Flows }, ({ flows }) => {
    const pulse = flows.reduce(step, empty)
    const expected = arrivals(flows)
      .slice(-recentPasses)
      .map((flow) => [flow.from, flow.to, flow.along])

    assert.deepStrictEqual(
      pulse.passes.map((pass) => [pass.from, pass.to, pass.along]),
      expected
    )
    assert.strictEqual(new Set(pulse.passes.map((pass) => pass.key)).size, pulse.passes.length)
  })

  it("a recorded message moves along its edge only when its letter is opened", () => {
    const id = MessageId.make("019ad3a0-0000-7000-8000-000000000001")
    const at = DateTime.makeUnsafe(0)
    const recorded = step(empty, {
      _tag: "MessageSent",
      at,
      from: NodeName.make("storm-window"),
      to: NodeName.make("storm-pm"),
      along: "talks",
      text: "Ship it",
      id
    })
    const opened = step(recorded, { _tag: "LetterOpened", at, id, node: NodeName.make("storm-pm") })
    const undelivered = step(recorded, {
      _tag: "MessageUndelivered",
      at,
      id,
      to: NodeName.make("storm-pm"),
      reason: "down"
    })

    assert.deepStrictEqual([recorded.passes.length, opened.passes.length, undelivered.passes.length], [0, 1, 0])
    assert.deepStrictEqual(undelivered.travelling, {})
  })

  it("holds at most a bounded number of unopened messages, and lets go of those to a node that went down", () => {
    const at = DateTime.makeUnsafe(0)

    const asleep = Array.from({ length: heldAtMost + 10 }, (_, n): Flow => ({
      _tag: "MessageSent",
      at,
      from: NodeName.make("storm-window"),
      to: NodeName.make("storm-lead"),
      along: "talks",
      text: "wake up",
      id: idOf(n)
    })).reduce(step, empty)
    const down = step(asleep, { _tag: "NodeDown", at, node: NodeName.make("storm-lead") })

    assert.strictEqual(Object.keys(asleep.travelling).length, heldAtMost)
    assert.isDefined(asleep.travelling[idOf(heldAtMost + 9)])
    assert.isUndefined(asleep.travelling[idOf(0)])
    assert.deepStrictEqual(down.travelling, {})
  })
  it.prop("shows each machine in the state it last moved to", { flows: Flows }, ({ flows }) => {
    const pulse = flows.reduce(step, empty)
    const expected = flows.reduce<Record<string, string>>(
      (latest, flow) => (flow._tag === "MachineChanged" ? { ...latest, [flow.machine]: flow.to } : latest),
      {}
    )

    assert.deepStrictEqual(pulse.machines, expected)
  })

  it.prop("shows each node as its latest up, asleep or down", { flows: Flows }, ({ flows }) => {
    const pulse = flows.reduce(step, empty)
    const states = { NodeUp: "up", NodeAsleep: "asleep", NodeDown: "down" } as const
    const expected = flows.reduce<Record<string, string>>(
      (latest, flow) =>
        flow._tag === "NodeUp" || flow._tag === "NodeAsleep" || flow._tag === "NodeDown"
          ? { ...latest, [flow.node]: states[flow._tag] }
          : latest,
      {}
    )

    assert.deepStrictEqual(pulse.liveness, expected)
  })
})
