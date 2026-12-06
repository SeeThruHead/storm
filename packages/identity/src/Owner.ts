import type { Actor } from "@storm/kernel/Actor.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Option } from "effect"

export const whose = (actor: Actor): Option.Option<NodeName> => {
  if (actor._tag === "Node") return Option.some(actor.node)
  if (actor._tag === "Person") return Option.some(NodeName.make(actor.handle))
  return Option.none()
}
