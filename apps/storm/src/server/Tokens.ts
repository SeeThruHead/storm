import { Node } from "@storm/graph/Definition.ts"
import { Graph } from "@storm/graph/Graph.ts"
import type { Definition } from "@storm/graph/Definition.ts"
import * as Logins from "@storm/identity/Logins.ts"
import { peopleIn } from "./People.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Array as Arr, Config, Effect, Layer, Option } from "effect"

export const tokenName = Logins.tokenName

const agentsIn = (definition: Definition): ReadonlyArray<NodeName> =>
  Object.entries(definition.nodes).flatMap(([name, node]) =>
    Node.isAnyOf(["Agent"])(node) ? [NodeName.make(name)] : []
  )

const windowOwner = (definition: Definition): Option.Option<NodeName> =>
  Arr.findFirst(Object.values(definition.nodes), (node) => Node.isAnyOf(["Window"])(node)).pipe(
    Option.flatMap((node) => (Node.isAnyOf(["Window"])(node) ? Option.some(node.owner) : Option.none()))
  )

export const ownerIn = (definition: Definition): Option.Option<Logins.Owner> =>
  Option.flatMap(windowOwner(definition), (name) =>
    Option.map(Option.fromNullishOr(peopleIn(definition).get(name)), (actor) => ({ name, actor }))
  )

export const rosterOf = (definition: Definition, ownerAlways = false): Logins.Roster => ({
  owner: ownerIn(definition),
  agents: agentsIn(definition),
  ownerAlways
})

const ownerAlways = Config.Boolean("STORM_OWNER_ALWAYS").pipe(Config.withDefault(false))

export const layer = Layer.unwrap(
  Effect.gen(function* () {
    const graph = yield* Graph
    const definition = yield* graph.definition
    const always = yield* ownerAlways

    return Logins.layer(rosterOf(definition, always))
  })
)
