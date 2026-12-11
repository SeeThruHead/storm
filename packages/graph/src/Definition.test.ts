import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Option, Schema } from "effect"
import { Definition, Level, Node, ProcessName, Processes, empty, merge, slicesOf } from "./Definition.ts"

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
        ([, node]) =>
          Node.isAnyOf(["Group"])(node) && node.level === "slice" && (node.process ?? "shared") in processes.known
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
        storm: Node.cases.Group.make({ display: "Storm", level: Level.make("slice"), boundary: "home" }),
        atlas: Node.cases.Group.make({
          display: "Atlas",
          level: Level.make("slice"),
          boundary: "work",
          process: ProcessName.make("own")
        }),
        area: Node.cases.Group.make({ display: "Area", level: Level.make("area"), boundary: "home" })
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

const queueWith = (lease: string) =>
  `{"nodes":{"tickets":{"_tag":"Queue","display":"Tickets","lease":"${lease}"}},"edges":[]}`

describe("a queue's lease", () => {
  const decoded = Schema.decodeUnknownOption(Schema.fromJsonString(Definition))

  it("is read from the graph as a length of time", () => {
    assert.isTrue(Option.isSome(decoded(queueWith("30 minutes"))))
  })

  it("refuses a lease that never runs out, which would mean no lease at all", () => {
    assert.isTrue(Option.isNone(decoded(queueWith("Infinity"))))
  })

  it("refuses a lease of no time at all, which would take every item back at once", () => {
    assert.isTrue(Option.isNone(decoded(queueWith("0 millis"))))
  })

  it("leaves a queue without one as it was: an item is held until it is released", () => {
    assert.isTrue(Option.isSome(decoded(`{"nodes":{"tickets":{"_tag":"Queue","display":"Tickets"}},"edges":[]}`)))
  })
})
