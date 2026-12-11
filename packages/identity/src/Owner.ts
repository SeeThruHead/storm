import { Actor } from "@storm/kernel/Actor.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Option } from "effect"

export const whose = Actor.match({
  Node: (node): Option.Option<NodeName> => Option.some(node.node),
  Person: (person): Option.Option<NodeName> => Option.some(NodeName.make(person.handle)),
  System: (): Option.Option<NodeName> => Option.none()
})
