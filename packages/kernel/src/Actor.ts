import { Schema } from "effect"
import { NodeName, PersonHandle } from "./Ids.ts"

export const NodeActor = Schema.TaggedStruct("Node", { node: NodeName })

export type NodeActor = typeof NodeActor.Type

export const PersonActor = Schema.TaggedStruct("Person", {
  handle: PersonHandle,
  name: Schema.NonEmptyString,
  role: Schema.String
})

export type PersonActor = typeof PersonActor.Type

export const SystemActor = Schema.TaggedStruct("System", { name: Schema.NonEmptyString })

export type SystemActor = typeof SystemActor.Type

export const Actor = Schema.Union([NodeActor, PersonActor, SystemActor]).pipe(Schema.toTaggedUnion("_tag"))

export type Actor = typeof Actor.Type

export const nodeActor = (node: NodeName): Actor => NodeActor.make({ node })
