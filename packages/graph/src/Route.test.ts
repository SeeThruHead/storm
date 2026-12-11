import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Definition } from "./Definition.ts"
import type { Edge } from "./Definition.ts"
import { team } from "./Preset.ts"
import { canReach, hops, isTwoWay } from "./Route.ts"
import type { Hop } from "./Route.ts"

const namesIn = (definition: Definition): ReadonlyArray<NodeName> =>
  [...new Set([...Object.keys(definition.nodes), ...definition.edges.flatMap((edge) => [edge.from, edge.to])])].map(
    (name) => NodeName.make(name)
  )

const leaves =
  (from: NodeName, hop: Hop) =>
  (edge: Edge): boolean =>
    edge.kind === hop.along && edge.from === from && edge.to === hop.to

const answers =
  (from: NodeName, hop: Hop) =>
  (edge: Edge): boolean =>
    edge.kind === hop.along && isTwoWay(edge.kind) && edge.from === hop.to && edge.to === from

const isAllowed = (definition: Definition, from: NodeName, hop: Hop): boolean =>
  definition.edges.some((edge) => leaves(from, hop)(edge) || answers(from, hop)(edge))

const node = (name: string) => NodeName.make(name)

describe("Route.hops", () => {
  it.prop(
    "hands a message only along an edge leaving the sender, or back along a two-way edge",
    { definition: Definition },
    ({ definition }) => {
      namesIn(definition).forEach((from) =>
        hops(definition, from).forEach((hop) => assert.isTrue(isAllowed(definition, from, hop)))
      )
    }
  )

  it.prop(
    "gives every edge between two nodes an outlet at its from end",
    { definition: Definition },
    ({ definition }) => {
      definition.edges
        .filter((edge) => Object.hasOwn(definition.nodes, edge.from) && Object.hasOwn(definition.nodes, edge.to))
        .forEach((edge) => assert.isTrue(canReach(definition, edge.from, edge.to)))
    }
  )

  it.prop("gives an edge to a node that is not there no outlet", { definition: Definition }, ({ definition }) => {
    definition.edges
      .filter((edge) => !Object.hasOwn(definition.nodes, edge.to))
      .forEach((edge) => assert.isFalse(canReach(definition, edge.from, edge.to)))
  })

  it("in the preset, the window and the PM talk, the room reaches every member, and workers report to the lead", () => {
    const crew = team(node("storm"), node("shane"))
    const reach = (from: string) => hops(crew, node(from)).map((hop) => hop.to)

    assert.deepStrictEqual(reach("storm-window"), [node("storm-pm")])
    assert.sameMembers(reach("storm-room"), [node("storm-pm"), node("storm-lead"), node("storm-workers")])
    assert.sameMembers(reach("storm-workers"), [node("storm-queue"), node("storm-room"), node("storm-lead")])
    assert.isTrue(canReach(crew, node("storm-pm"), node("storm-window")))
    assert.isFalse(canReach(crew, node("storm-window"), node("storm-lead")))
    assert.isFalse(canReach(crew, node("storm-queue"), node("storm-workers")))
  })
})
