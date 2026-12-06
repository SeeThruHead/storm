import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Definition } from "./Definition.ts"
import type { Edge } from "./Definition.ts"
import { team } from "./Preset.ts"
import { canReach, hops } from "./Route.ts"
import type { Hop } from "./Route.ts"

const namesIn = (definition: Definition): ReadonlyArray<NodeName> =>
  [...new Set([...Object.keys(definition.nodes), ...definition.edges.flatMap((edge) => [edge.from, edge.to])])].map(
    (name) => NodeName.make(name)
  )

const joins =
  (from: NodeName, hop: Hop) =>
  (edge: Edge): boolean =>
    edge.kind === hop.along && [edge.from, edge.to].includes(from) && [edge.from, edge.to].includes(hop.to)

const leaves =
  (from: NodeName, hop: Hop) =>
  (edge: Edge): boolean =>
    edge.kind === hop.along && edge.from === from && edge.to === hop.to

const isChannel = (definition: Definition, name: NodeName): boolean => definition.nodes[name]?._tag === "Channel"

const node = (name: string) => NodeName.make(name)

describe("Route.hops", () => {
  it.prop(
    "never hands a message to a node no edge joins to the sender",
    { definition: Definition },
    ({ definition }) => {
      namesIn(definition).forEach((from) =>
        hops(definition, from).forEach((hop) => assert.isTrue(definition.edges.some(joins(from, hop))))
      )
    }
  )

  it.prop(
    "only a room hands messages back along an edge pointing at it",
    { definition: Definition },
    ({ definition }) => {
      namesIn(definition)
        .filter((from) => !isChannel(definition, from))
        .forEach((from) =>
          hops(definition, from).forEach((hop) => assert.isTrue(definition.edges.some(leaves(from, hop))))
        )
    }
  )

  it("in the preset, the window reaches only the PM and the room reaches every member", () => {
    const crew = team(node("storm"), node("shane"))

    assert.deepStrictEqual(hops(crew, node("storm-window")), [{ to: node("storm-pm"), along: "talks" }])
    assert.sameMembers(
      hops(crew, node("storm-room")).map((hop) => hop.to),
      [node("storm-pm"), node("storm-lead"), node("storm-workers")]
    )
    assert.isFalse(canReach(crew, node("storm-window"), node("storm-lead")))
    assert.isFalse(canReach(crew, node("storm-pm"), node("storm-window")))
  })
})
