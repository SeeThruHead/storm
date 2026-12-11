import { assert, describe, it } from "@effect/vitest"
import { Definition } from "@storm/graph/Definition.ts"
import type { Shown } from "@storm/graph/Definition.ts"
import type { Flow } from "@storm/graph/Flow.ts"
import * as Pulse from "@storm/graph/Pulse.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Schema } from "effect"
import { draw, travels } from "./graphLayout.ts"

const at = DateTime.makeUnsafe(0)

const node = (name: string) => NodeName.make(name)

const team = (shown: Shown | undefined) =>
  Schema.decodeSync(Definition)({
    nodes: {
      storm: { _tag: "Group", display: "Storm", level: "slice", boundary: "home" },
      window: { _tag: "Window", in: "storm", owner: "shane" },
      pm: { _tag: "Agent", in: "storm", role: "PM" },
      deploy: { _tag: "Machine", in: "storm", display: "Deploy" }
    },
    edges: [{ kind: "talks", from: "window", to: "pm", ...(shown ? { shown } : {}) }]
  })

const sent = (from: string, to: string): Flow => ({
  _tag: "MessageSent",
  at,
  from: node(from),
  to: node(to),
  along: "talks",
  text: "hello"
})

const pulseOf = (flows: ReadonlyArray<Flow>) => flows.reduce(Pulse.step, Pulse.empty)

describe("the live graph layout", () => {
  it("draws a reply along the same talks edge, travelling back the other way, and counts both", () => {
    const pulse = pulseOf([sent("window", "pm"), sent("pm", "window")])
    const drawing = draw(team(undefined), pulse)
    const [edge] = drawing.edges
    const moving = travels(drawing, pulse)

    assert.strictEqual(edge?.sent, 2)
    assert.deepStrictEqual(
      moving.map((travel) => `${travel.from} to ${travel.to}`),
      ["window to pm", "pm to window"]
    )
    assert.notStrictEqual(moving[0]?.path, moving[1]?.path)
  })

  it("counts traffic on an edge not shown always, but does not move it across the graph", () => {
    const pulse = pulseOf([sent("window", "pm")])

    const quiet = (["on-request", "never"] as const).map((shown) => {
      const drawing = draw(team(shown), pulse)

      return { sent: drawing.edges[0]?.sent, moving: travels(drawing, pulse).length }
    })

    assert.deepStrictEqual(quiet, [
      { sent: 1, moving: 0 },
      { sent: 1, moving: 0 }
    ])
  })

  it("shows a machine in the state it last moved to", () => {
    const pulse = pulseOf([
      { _tag: "MachineChanged", at, machine: node("deploy"), from: "idle", to: "building", subject: "ST-140" }
    ])

    const drawing = draw(team(undefined), pulse)

    assert.deepStrictEqual(
      drawing.nodes.map((placed) => [placed.name, placed.state]),
      [
        ["window", ""],
        ["pm", ""],
        ["deploy", "building"]
      ]
    )
  })
})
