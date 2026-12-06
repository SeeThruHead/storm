import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Result, Schema } from "effect"
import { Definition, EdgeKind, Node } from "./Definition.ts"
import type { Edge } from "./Definition.ts"
import { Edit, apply, applyAll, inverse, inverseAll, isWired } from "./Edit.ts"

const Wired = Definition.check(Schema.makeFilter(isWired))

const freshEdge = (definition: Definition, kind: EdgeKind): Edge | undefined => {
  const names = Object.keys(definition.nodes).map((name) => NodeName.make(name))
  const pairs = names.flatMap((from) => names.map((to) => ({ kind, from, to })))

  return pairs.find(
    (edge) => !definition.edges.some((other) => other.kind === kind && other.from === edge.from && other.to === edge.to)
  )
}

describe("Edit.apply", () => {
  it.prop(
    "leaves no edge pointing at a node that is not there, whatever is applied",
    { start: Wired, edit: Edit },
    ({ start, edit }) => {
      assert.isTrue(isWired(Result.getOrElse(apply(start, edit), () => start)))
    }
  )

  it.prop(
    "cutting an edge just connected gives back the graph it started from",
    { start: Wired, kind: EdgeKind },
    ({ start, kind }) => {
      const edge = freshEdge(start, kind)
      if (edge === undefined) return

      const roundTrip = Result.flatMap(apply(start, { _tag: "Connect", edge }), (connected) =>
        apply(connected, { _tag: "Cut", edge })
      )

      assert.deepStrictEqual(roundTrip, Result.succeed(start))
    }
  )

  it.prop("removing a node cuts every edge that touched it", { start: Wired }, ({ start }) => {
    const name = Object.keys(start.nodes).map((key) => NodeName.make(key))[0]
    if (name === undefined) return

    const after = Result.getOrThrow(apply(start, { _tag: "RemoveNode", name }))

    assert.isFalse(name in after.nodes)
    assert.isFalse(after.edges.some((edge) => edge.from === name || edge.to === name))
  })

  it.prop("refuses connecting the same edge twice", { start: Wired, kind: EdgeKind }, ({ start, kind }) => {
    const edge = freshEdge(start, kind)
    if (edge === undefined) return

    const twice = Result.flatMap(apply(start, { _tag: "Connect", edge }), (once) =>
      apply(once, { _tag: "Connect", edge })
    )

    assert.isTrue(Result.isFailure(twice))
  })

  it.prop(
    "changing a node keeps its kind: another kind is refused, the same kind replaces it and keeps its edges",
    { start: Wired, at: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)), node: Node },
    ({ start, at, node }) => {
      const names = Object.keys(start.nodes).map((key) => NodeName.make(key))
      const name = names[at % Math.max(names.length, 1)]
      if (name === undefined) return

      const changed = apply(start, { _tag: "ChangeNode", name, node })

      if (start.nodes[name]?._tag !== node._tag) return assert.isTrue(Result.isFailure(changed))
      const after = Result.getOrThrow(changed)
      assert.deepStrictEqual(after.nodes[name], node)
      assert.deepStrictEqual(after.edges, start.edges)
    }
  )
})

const sorted = (definition: Definition) => ({
  nodes: Object.entries(definition.nodes).toSorted(([left], [right]) => left.localeCompare(right)),
  edges: definition.edges.map((edge) => `${edge.kind} ${edge.from} ${edge.to}`).toSorted()
})

const aimed = (start: Definition, at: number, aim: string, edit: Edit): Edit => {
  const names = Object.keys(start.nodes).map((key) => NodeName.make(key))
  const name = names[at % Math.max(names.length, 1)]
  const edge = start.edges[at % Math.max(start.edges.length, 1)]
  if (aim === "remove" && name !== undefined) return { _tag: "RemoveNode", name }
  if (aim === "cut" && edge !== undefined) return { _tag: "Cut", edge }
  if (aim === "change" && name !== undefined && start.nodes[name] !== undefined) {
    return { _tag: "ChangeNode", name, node: start.nodes[name] }
  }

  return edit
}

describe("Edit.inverse", () => {
  it.prop(
    "applying an edit and then its inverse gives back the same nodes and edges",
    {
      start: Wired,
      edit: Edit,
      at: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
      aim: Schema.Literals(["remove", "cut", "change", "any"])
    },
    ({ start, edit, at, aim }) => {
      const made = aimed(start, at, aim, edit)
      const after = apply(start, made)
      if (Result.isFailure(after)) return

      const undone = Result.getOrThrow(applyAll(after.success, inverse(start, made)))

      assert.deepStrictEqual(sorted(undone), sorted(start))
    }
  )

  it.prop(
    "undoing a removed node brings back every edge that touched it",
    { start: Wired, kind: EdgeKind },
    ({ start, kind }) => {
      const edge = freshEdge(start, kind)
      if (edge === undefined) return
      const wired = Result.getOrThrow(apply(start, { _tag: "Connect", edge }))
      const removal: Edit = { _tag: "RemoveNode", name: edge.from }

      const undone = Result.flatMap(apply(wired, removal), (removed) => applyAll(removed, inverse(wired, removal)))

      assert.deepStrictEqual(sorted(Result.getOrThrow(undone)), sorted(wired))
    }
  )

  it.prop(
    "undoing a batch that wires a node in and then removes it brings both back to the start",
    { start: Wired, kind: EdgeKind },
    ({ start, kind }) => {
      const edge = freshEdge(start, kind)
      if (edge === undefined) return
      const batch: ReadonlyArray<Edit> = [
        { _tag: "Connect", edge },
        { _tag: "RemoveNode", name: edge.to }
      ]

      const undone = Result.flatMap(applyAll(start, batch), (after) => applyAll(after, inverseAll(start, batch)))

      assert.deepStrictEqual(sorted(Result.getOrThrow(undone)), sorted(start))
    }
  )
})
