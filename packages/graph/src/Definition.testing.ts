import { NodeName } from "@storm/kernel/Ids.ts"
import type { Definition, Node } from "./Definition.ts"

const has = (definition: Definition, name: string): boolean => Object.hasOwn(definition.nodes, name)

const keepsContainer = (definition: Definition, name: string, container: NodeName): boolean =>
  has(definition, container) && container < name

const contained = (definition: Definition, name: NodeName, node: Node): Node => {
  if (node._tag === "Human" || node.in === undefined) return node
  if (keepsContainer(definition, name, node.in)) return node
  const { in: _dropped, ...rest } = node
  return rest
}

const owned = (definition: Definition, name: NodeName, node: Node): Node => {
  if (node._tag !== "Window" && node._tag !== "Terminal") return node
  return has(definition, node.owner) ? node : { ...node, owner: name }
}

export const tidy = (definition: Definition): Definition => ({
  ...definition,
  nodes: Object.fromEntries(
    Object.entries(definition.nodes).map(([name, node]) => {
      const named = NodeName.make(name)
      return [name, owned(definition, named, contained(definition, named, node))]
    })
  ),
  edges: definition.edges.filter((edge) => has(definition, edge.from) && has(definition, edge.to))
})
