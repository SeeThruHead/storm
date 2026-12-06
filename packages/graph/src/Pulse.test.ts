import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { Flow } from "./Flow.ts"
import { edgeKey, empty, recentPasses, step } from "./Pulse.ts"

const Flows = Schema.Array(Flow)

const sentOnly = (flows: ReadonlyArray<Flow>) => flows.flatMap((flow) => (flow._tag === "MessageSent" ? [flow] : []))

describe("Pulse.step", () => {
  it.prop("counts every message sent along each edge, whatever else happens", { flows: Flows }, ({ flows }) => {
    const pulse = flows.reduce(step, empty)
    const expected = sentOnly(flows).reduce<Record<string, number>>((counts, flow) => {
      const key = edgeKey(flow.from, flow.to, flow.along)

      return { ...counts, [key]: (counts[key] ?? 0) + 1 }
    }, {})

    assert.deepStrictEqual(pulse.sent, expected)
  })

  it.prop("keeps the latest passes in order, each once, up to the limit", { flows: Flows }, ({ flows }) => {
    const pulse = flows.reduce(step, empty)
    const expected = sentOnly(flows)
      .slice(-recentPasses)
      .map((flow) => [flow.from, flow.to, flow.along])

    assert.deepStrictEqual(
      pulse.passes.map((pass) => [pass.from, pass.to, pass.along]),
      expected
    )
    assert.strictEqual(new Set(pulse.passes.map((pass) => pass.key)).size, pulse.passes.length)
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
