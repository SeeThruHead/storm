import { Graph } from "@storm/graph/Graph.ts"
import type { Definition } from "@storm/graph/Definition.ts"
import * as Logins from "@storm/identity/Logins.ts"
import { peopleIn } from "./People.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Array as Arr, Effect, Layer, Option } from "effect"

export const tokenName = Logins.tokenName

const agentsIn = (definition: Definition): ReadonlyArray<NodeName> =>
  Object.entries(definition.nodes).flatMap(([name, node]) => (node._tag === "Agent" ? [NodeName.make(name)] : []))

const windowOwner = (definition: Definition): Option.Option<NodeName> =>
  Arr.findFirst(Object.values(definition.nodes), (node) => node._tag === "Window").pipe(
    Option.flatMap((node) => (node._tag === "Window" ? Option.some(node.owner) : Option.none()))
  )

export const ownerIn = (definition: Definition): Option.Option<Logins.Owner> =>
  Option.flatMap(windowOwner(definition), (name) =>
    Option.map(Option.fromNullishOr(peopleIn(definition).get(name)), (actor) => ({ name, actor }))
  )

export const rosterOf = (definition: Definition): Logins.Roster => ({
  owner: ownerIn(definition),
  agents: agentsIn(definition)
})

export const layer = Layer.unwrap(
  Effect.map(
    Effect.flatMap(Effect.service(Graph), (graph) => graph.definition),
    (definition) => Logins.layer(rosterOf(definition))
  )
)
