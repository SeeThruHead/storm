import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Result, Schema } from "effect"
import { Definition, EdgeKind, Node } from "./Definition.ts"
import type { Edge } from "./Definition.ts"
import { tidy } from "./Definition.testing.ts"
import { Edit, apply, applyAll, inverse, inverseAll, isWired } from "./Edit.ts"

const freshEdge = (definition: Definition, kind: EdgeKind): Edge | undefined => {
  const names = Object.keys(definition.nodes).map((name) => NodeName.make(name))
  const pairs = names.flatMap((from) => names.map((to) => ({ kind, from, to })))

  return pairs.find(
    (edge) => !definition.edges.some((other) => other.kind === kind && other.from === edge.from && other.to === edge.to)
  )
}

const isSameKind = (before: Node | undefined, after: Node): boolean =>
  before !== undefined && Node.isAnyOf([before._tag])(after)

const holds = (node: Node, name: NodeName): boolean => {
  if (Node.isAnyOf(["Window", "Terminal"])(node)) return node.owner === name || node.in === name

  return !Node.isAnyOf(["Human"])(node) && node.in === name
}

const isHeld = (definition: Definition, name: NodeName): boolean =>
  Object.entries(definition.nodes).some(([other, node]) => other !== name && holds(node, name))

describe("Edit.apply", () => {
  it.prop(
    "never leaves an edge, container or owner pointing at a node that is not there, nor a circle of containers",
    { raw: Definition, edit: Edit },
    ({ raw, edit }) => {
      const start = tidy(raw)

      assert.isTrue(isWired(start))
      assert.isTrue(isWired(Result.getOrElse(apply(start, edit), () => start)))
    }
  )

  it.prop(
    "cutting an edge just connected gives back the graph it started from",
    { raw: Definition, kind: EdgeKind },
    ({ raw, kind }) => {
      const start = tidy(raw)
      const edge = freshEdge(start, kind)

      if (edge === undefined) return

      const roundTrip = Result.flatMap(apply(start, Edit.cases.Connect.make({ edge })), (connected) =>
        apply(connected, Edit.cases.Cut.make({ edge }))
      )

      assert.deepStrictEqual(roundTrip, Result.succeed(start))
    }
  )

  it.prop(
    "removing a node cuts every edge that touched it, and is refused while another node sits in it or is owned by it",
    { raw: Definition },
    ({ raw }) => {
      const start = tidy(raw)
      const name = Object.keys(start.nodes).map((key) => NodeName.make(key))[0]

      if (name === undefined) return

      const removed = apply(start, Edit.cases.RemoveNode.make({ name }))

      if (isHeld(start, name)) return assert.isTrue(Result.isFailure(removed))
      const after = Result.getOrThrow(removed)
      assert.isFalse(name in after.nodes)
      assert.isFalse(after.edges.some((edge) => edge.from === name || edge.to === name))
    }
  )

  it("refuses wiring to a node that is not there, naming it", () => {
    const start = Schema.decodeSync(Definition)({
      nodes: { solo: Node.cases.Channel.make({ display: "Solo" }) },
      edges: []
    })

    const edge = { kind: "talks" as const, from: NodeName.make("solo"), to: NodeName.make("ghost") }

    const refused = Result.flip(apply(start, Edit.cases.Connect.make({ edge })))

    assert.deepStrictEqual(
      Result.map(refused, (error) => error.message),
      Result.succeed("solo is set to talk to ghost, but there is no node ghost.")
    )
  })

  it.prop("refuses connecting the same edge twice", { raw: Definition, kind: EdgeKind }, ({ raw, kind }) => {
    const start = tidy(raw)
    const edge = freshEdge(start, kind)

    if (edge === undefined) return

    const twice = Result.flatMap(apply(start, Edit.cases.Connect.make({ edge })), (once) =>
      apply(once, Edit.cases.Connect.make({ edge }))
    )

    assert.isTrue(Result.isFailure(twice))
  })

  it.prop(
    "changing a node keeps its kind: another kind is refused, the same kind replaces it and keeps its edges",
    { raw: Definition, at: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)), node: Node },
    ({ raw, at, node }) => {
      const start = tidy(raw)
      const names = Object.keys(start.nodes).map((key) => NodeName.make(key))
      const name = names[at % Math.max(names.length, 1)]

      if (name === undefined) return

      const changed = apply(start, Edit.cases.ChangeNode.make({ name, node }))

      if (!isSameKind(start.nodes[name], node)) return assert.isTrue(Result.isFailure(changed))

      if (Result.isFailure(changed))
        return assert.isFalse(isWired({ ...start, nodes: { ...start.nodes, [name]: node } }))
      assert.deepStrictEqual(changed.success.nodes[name], node)
      assert.deepStrictEqual(changed.success.edges, start.edges)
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

  if (aim === "remove" && name !== undefined) return Edit.cases.RemoveNode.make({ name })

  if (aim === "cut" && edge !== undefined) return Edit.cases.Cut.make({ edge })

  if (aim === "change" && name !== undefined && start.nodes[name] !== undefined) {
    return Edit.cases.ChangeNode.make({ name, node: start.nodes[name] })
  }

  return edit
}

describe("Edit.inverse", () => {
  it.prop(
    "applying an edit and then its inverse gives back the same nodes and edges",
    {
      raw: Definition,
      edit: Edit,
      at: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
      aim: Schema.Literals(["remove", "cut", "change", "any"])
    },
    ({ raw, edit, at, aim }) => {
      const start = tidy(raw)
      const made = aimed(start, at, aim, edit)
      const after = apply(start, made)

      if (Result.isFailure(after)) return

      const undone = Result.getOrThrow(applyAll(after.success, inverse(start, made)))

      assert.deepStrictEqual(sorted(undone), sorted(start))
    }
  )

  it.prop(
    "undoing a removed node brings back every edge that touched it",
    { raw: Definition, kind: EdgeKind },
    ({ raw, kind }) => {
      const start = tidy(raw)
      const edge = freshEdge(start, kind)

      if (edge === undefined) return
      const wired = Result.getOrThrow(apply(start, Edit.cases.Connect.make({ edge })))
      const removal: Edit = Edit.cases.RemoveNode.make({ name: edge.from })
      const removed = apply(wired, removal)

      if (Result.isFailure(removed)) return assert.isTrue(isHeld(wired, edge.from))

      const undone = applyAll(removed.success, inverse(wired, removal))

      assert.deepStrictEqual(sorted(Result.getOrThrow(undone)), sorted(wired))
    }
  )

  it.prop(
    "undoing a batch that wires a node in and then removes it brings both back to the start",
    { raw: Definition, kind: EdgeKind },
    ({ raw, kind }) => {
      const start = tidy(raw)
      const edge = freshEdge(start, kind)

      if (edge === undefined) return

      const batch: ReadonlyArray<Edit> = [
        Edit.cases.Connect.make({ edge }),
        Edit.cases.RemoveNode.make({ name: edge.to })
      ]

      const after = applyAll(start, batch)

      if (Result.isFailure(after)) return assert.isTrue(isHeld(start, edge.to))

      const undone = applyAll(after.success, inverseAll(start, batch))

      assert.deepStrictEqual(sorted(Result.getOrThrow(undone)), sorted(start))
    }
  )
})
