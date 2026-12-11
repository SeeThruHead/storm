import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { Definition, Level, Node, ProcessName, Processes, Role, merge } from "./Definition.ts"
import { tidy } from "./Definition.testing.ts"
import { isWired } from "./Edit.ts"
import { expand, processName, team } from "./Preset.ts"

const processes = Schema.decodeSync(Processes)({
  fallback: processName,
  known: {
    [processName]: { name: processName, display: "PM preset", roles: ["PM"], chat: "PM", board: [], who: "Who" },
    own: { name: "own", display: "own", roles: ["lead"], chat: "lead", board: [], who: "Who" }
  }
})

const owner = NodeName.make("shane")

const Slice = Schema.Struct({ name: NodeName, own: Schema.Boolean })

const withSlices = (definition: Definition, slices: ReadonlyArray<typeof Slice.Type>): Definition =>
  merge(
    definition,
    Schema.decodeSync(Definition)({
      nodes: Object.fromEntries(
        slices.map(({ name, own }) => [
          name,
          Node.cases.Group.make({
            display: name,
            level: Level.make("slice"),
            boundary: "home",
            ...(own ? { process: ProcessName.make("own") } : {})
          })
        ])
      ),
      edges: []
    })
  )

const withOwner = (definition: Definition): Definition => ({
  ...definition,
  nodes: { [owner]: Node.cases.Human.make({ display: "Shane" }), ...definition.nodes }
})

const node = (name: string) => NodeName.make(name)

describe("Preset.expand", () => {
  it.prop(
    "expanding twice gives the same graph as expanding once",
    { definition: Definition, slices: Schema.Array(Slice) },
    ({ definition, slices }) => {
      const once = expand(withSlices(definition, slices), processes, owner)

      assert.deepStrictEqual(expand(once, processes, owner), once)
    }
  )

  it.prop(
    "grows a sound graph into a sound graph: every edge, container and owner it adds names a node that is there",
    { definition: Definition, slices: Schema.Array(Slice) },
    ({ definition, slices }) => {
      const start = withSlices(withOwner(tidy(definition)), slices)

      assert.isTrue(isWired(start))
      assert.isTrue(isWired(expand(start, processes, owner)))
    }
  )

  it("gives every bare slice on the preset its team, and leaves other processes and furnished slices alone", () => {
    const start = merge(
      withSlices({ nodes: {}, edges: [] }, [
        { name: node("storm"), own: false },
        { name: node("homelab"), own: true },
        { name: node("media"), own: false }
      ]),
      Schema.decodeSync(Definition)({
        nodes: { "media-encoder": Node.cases.Agent.make({ in: NodeName.make("media"), role: Role.make("worker") }) },
        edges: []
      })
    )

    const grown = expand(start, processes, owner)

    assert.deepStrictEqual(grown, merge(start, team(node("storm"), owner)))
    assert.deepStrictEqual(grown.nodes[node("storm-window")], Node.cases.Window.make({ in: node("storm"), owner }))
  })
})
