import { assert, describe, it } from "@effect/vitest"
import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Schema } from "effect"
import { Flow } from "./Flow.ts"
import { edgeKey, empty, heldAtMost, recentPasses, step } from "./Pulse.ts"

const Flows = Schema.Array(Flow)

type Sent = Extract<Flow, { readonly _tag: "MessageSent" }>

type Model = { readonly travelling: ReadonlyMap<string, Sent>; readonly arrived: ReadonlyArray<Sent> }

const modelStep = (model: Model, flow: Flow): Model => {
  if (Flow.isAnyOf(["MessageSent"])(flow) && flow.id === undefined)
    return { ...model, arrived: [...model.arrived, flow] }

  if (Flow.isAnyOf(["MessageSent"])(flow))
    return { ...model, travelling: new Map([...model.travelling, [flow.id ?? "", flow] as const].slice(-heldAtMost)) }

  if (Flow.isAnyOf(["NodeDown"])(flow))
    return {
      ...model,
      travelling: new Map([...model.travelling].filter(([, sent]) => sent.from !== flow.node && sent.to !== flow.node))
    }

  if (Flow.isAnyOf(["MessageDeadLettered"])(flow))
    return { ...model, travelling: new Map([...model.travelling].filter(([id]) => id !== flow.id)) }

  if (!Flow.isAnyOf(["LetterOpened", "MessageUndelivered"])(flow)) return model
  const travelling = new Map([...model.travelling].filter(([id]) => id !== flow.id))
  const found = model.travelling.get(flow.id)

  if (Flow.isAnyOf(["MessageUndelivered"])(flow) || found === undefined) return { ...model, travelling }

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

    const recorded = step(
      empty,
      Flow.cases.MessageSent.make({
        at,
        from: NodeName.make("storm-window"),
        to: NodeName.make("storm-pm"),
        along: "talks",
        text: "Ship it",
        id
      })
    )

    const opened = step(recorded, Flow.cases.LetterOpened.make({ at, id, node: NodeName.make("storm-pm") }))

    const undelivered = step(
      recorded,
      Flow.cases.MessageUndelivered.make({
        at,
        id,
        to: NodeName.make("storm-pm"),
        reason: "down"
      })
    )

    assert.deepStrictEqual([recorded.passes.length, opened.passes.length, undelivered.passes.length], [0, 1, 0])
    assert.deepStrictEqual(undelivered.travelling, {})
  })

  it("holds at most a bounded number of unopened messages, and lets go of those to a node that went down", () => {
    const at = DateTime.makeUnsafe(0)

    const asleep = Array.from({ length: heldAtMost + 10 }, (_, n): Flow =>
      Flow.cases.MessageSent.make({
        at,
        from: NodeName.make("storm-window"),
        to: NodeName.make("storm-lead"),
        along: "talks",
        text: "wake up",
        id: idOf(n)
      })
    ).reduce(step, empty)

    const down = step(asleep, Flow.cases.NodeDown.make({ at, node: NodeName.make("storm-lead") }))

    assert.strictEqual(Object.keys(asleep.travelling).length, heldAtMost)
    assert.isDefined(asleep.travelling[idOf(heldAtMost + 9)])
    assert.isUndefined(asleep.travelling[idOf(0)])
    assert.deepStrictEqual(down.travelling, {})
  })
  it.prop("shows each machine in the state it last moved to", { flows: Flows }, ({ flows }) => {
    const pulse = flows.reduce(step, empty)

    const expected = flows.reduce<Record<string, string>>(
      (latest, flow) => (Flow.isAnyOf(["MachineChanged"])(flow) ? { ...latest, [flow.machine]: flow.to } : latest),
      {}
    )

    assert.deepStrictEqual(pulse.machines, expected)
  })

  it.prop("shows each node as its latest up, asleep or down", { flows: Flows }, ({ flows }) => {
    const pulse = flows.reduce(step, empty)
    const states = { NodeUp: "up", NodeAsleep: "asleep", NodeDown: "down" } as const

    const expected = flows.reduce<Record<string, string>>(
      (latest, flow) =>
        Flow.isAnyOf(["NodeUp", "NodeAsleep", "NodeDown"])(flow)
          ? { ...latest, [flow.node]: states[flow._tag] }
          : latest,
      {}
    )

    assert.deepStrictEqual(pulse.liveness, expected)
  })
})
