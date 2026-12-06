import { Principals, principalsOf } from "@storm/framework/Identity.ts"
import { Graph } from "@storm/graph/Graph.ts"
import type { Definition } from "@storm/graph/Definition.ts"
import { SecretName, Vault } from "@storm/identity/Vault.ts"
import { PersonActor, SystemActor, nodeActor } from "@storm/kernel/Actor.ts"
import type { Actor } from "@storm/kernel/Actor.ts"
import { NodeName, PersonHandle } from "@storm/kernel/Ids.ts"
import { Array as Arr, Effect, Layer, Option, Redacted } from "effect"
import { SecureRandom } from "effect/crypto"

export const tokenName = SecretName.make("storm-token")

const tokenBytes = 32

const hex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")

const agentsIn = (definition: Definition): ReadonlyArray<NodeName> =>
  Object.entries(definition.nodes).flatMap(([name, node]) => (node._tag === "Agent" ? [NodeName.make(name)] : []))

const nobody = SystemActor.make({ name: "nobody" })

const windowOwner = (definition: Definition): Option.Option<NodeName> =>
  Arr.findFirst(Object.values(definition.nodes), (node) => node._tag === "Window").pipe(
    Option.flatMap((node) => (node._tag === "Window" ? Option.some(node.owner) : Option.none()))
  )

export const anonymousIn = (definition: Definition): Actor =>
  Option.match(
    Option.flatMap(windowOwner(definition), (name) => {
      const node = definition.nodes[name]
      return node?._tag === "Human" ? Option.some({ name, display: node.display }) : Option.none()
    }),
    {
      onNone: () => nobody,
      onSome: (human) => PersonActor.make({ handle: PersonHandle.make(human.name), name: human.display, role: "owner" })
    }
  )

const minted = Effect.fnUntraced(function* (agent: NodeName) {
  const vault = yield* Vault
  const random = yield* SecureRandom.SecureRandom
  const bytes = yield* random.randomBytes(tokenBytes)
  const token = Redacted.make(hex(bytes))
  yield* vault.put(agent, tokenName, token)

  return token
})

const tokenFor = Effect.fnUntraced(function* (agent: NodeName) {
  const vault = yield* Vault

  return yield* vault.read(agent, tokenName).pipe(Effect.catchTag("VaultUnavailable", () => minted(agent)))
})

export const layer = Layer.effect(
  Principals,
  Effect.gen(function* () {
    const graph = yield* Graph
    const definition = yield* graph.definition
    const holders = yield* Effect.forEach(agentsIn(definition), (agent) =>
      Effect.map(tokenFor(agent), (token) => ({ token, actor: nodeActor(agent) }))
    )

    return principalsOf(anonymousIn(definition), holders)
  })
)

export const untokened = Layer.effect(
  Principals,
  Effect.map(
    Effect.flatMap(Effect.service(Graph), (graph) => graph.definition),
    (definition) => principalsOf(anonymousIn(definition), [])
  )
)
