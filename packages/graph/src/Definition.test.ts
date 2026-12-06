import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { Definition, Processes, empty, merge, slicesOf } from "./Definition.ts"

const processes = Schema.decodeSync(Processes)({
  fallback: "shared",
  known: {
    shared: { name: "shared", display: "shared", roles: ["lead"], chat: "lead", board: ["who"], who: "Who" },
    own: { name: "own", display: "own", roles: ["worktree"], chat: "worktree", board: [], who: "Trees" }
  }
})

describe("Definition.merge", () => {
  it.prop(
    "is associative, so the order teams are added in cannot change the graph",
    { a: Definition, b: Definition, c: Definition },
    ({ a, b, c }) => {
      assert.deepStrictEqual(merge(merge(a, b), c), merge(a, merge(b, c)))
    }
  )

  it.prop("has the empty graph as its identity", { graph: Definition }, ({ graph }) => {
    assert.deepStrictEqual(merge(empty, graph), graph)
    assert.deepStrictEqual(merge(graph, empty), graph)
  })
})

describe("Definition.slicesOf", () => {
  it.prop(
    "gives exactly the slice groups whose process is known, each with that process",
    { graph: Definition },
    ({ graph }) => {
      const slices = slicesOf(graph, processes)
      const expected = Object.entries(graph.nodes).filter(
        ([, node]) => node._tag === "Group" && node.level === "slice" && (node.process ?? "shared") in processes.known
      )

      assert.deepStrictEqual(
        slices.map((slice) => slice.node),
        expected.map(([name]) => NodeName.make(name))
      )
      assert.isTrue(slices.every((slice) => processes.known[slice.process.name] === slice.process))
    }
  )

  it("falls back to the shared process when a slice names none", () => {
    const graph = Schema.decodeSync(Definition)({
      nodes: {
        storm: { _tag: "Group", display: "Storm", level: "slice", boundary: "home" },
        atlas: { _tag: "Group", display: "Atlas", level: "slice", boundary: "work", process: "own" },
        area: { _tag: "Group", display: "Area", level: "area", boundary: "home" }
      },
      edges: []
    })

    assert.deepStrictEqual(
      slicesOf(graph, processes).map((slice) => [slice.node, slice.process.name]),
      [
        ["storm", "shared"],
        ["atlas", "own"]
      ]
    )
  })
})
