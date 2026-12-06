import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Result, Schema } from "effect"
import { Definition, EdgeKind } from "./Definition.ts"
import type { Edge } from "./Definition.ts"
import { Edit, apply, isWired } from "./Edit.ts"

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
})
