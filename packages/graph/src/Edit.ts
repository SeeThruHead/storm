import { NodeName } from "@storm/kernel/Ids.ts"
import { Result, Schema } from "effect"
import { Definition, Edge, Node } from "./Definition.ts"

export const AddNode = Schema.TaggedStruct("AddNode", { name: NodeName, node: Node })
export const RemoveNode = Schema.TaggedStruct("RemoveNode", { name: NodeName })
export const Connect = Schema.TaggedStruct("Connect", { edge: Edge })
export const Cut = Schema.TaggedStruct("Cut", { edge: Edge })

export const Edit = Schema.Union([AddNode, RemoveNode, Connect, Cut])
export type Edit = typeof Edit.Type

export class EditRefused extends Schema.TaggedError<EditRefused, { readonly brand: unique symbol }>()("EditRefused", {
  edit: Edit,
  message: Schema.String
}) {}

const has = (definition: Definition, name: NodeName): boolean => Object.hasOwn(definition.nodes, name)

const sameEdge =
  (left: Edge) =>
  (right: Edge): boolean =>
    left.kind === right.kind && left.from === right.from && left.to === right.to

const touches =
  (name: NodeName) =>
  (edge: Edge): boolean =>
    edge.from === name || edge.to === name

const withoutNode = (definition: Definition, name: NodeName): Definition => ({
  ...definition,
  nodes: Object.fromEntries(Object.entries(definition.nodes).filter(([key]) => key !== name)),
  edges: definition.edges.filter((edge) => !touches(name)(edge))
})

const addEdge = (definition: Definition, edge: Edge): Result.Result<Definition, string> => {
  if (!has(definition, edge.from)) return Result.fail(`There is no node ${edge.from} to wire from.`)
  if (!has(definition, edge.to)) return Result.fail(`There is no node ${edge.to} to wire to.`)
  if (definition.edges.some(sameEdge(edge))) return Result.fail(`${edge.from} already ${edge.kind} ${edge.to}.`)

  return Result.succeed({ ...definition, edges: [...definition.edges, edge] })
}

const removeEdge = (definition: Definition, edge: Edge): Result.Result<Definition, string> =>
  definition.edges.some(sameEdge(edge))
    ? Result.succeed({ ...definition, edges: definition.edges.filter((other) => !sameEdge(edge)(other)) })
    : Result.fail(`${edge.from} does not ${edge.kind} ${edge.to}.`)

const step = (definition: Definition, edit: Edit): Result.Result<Definition, string> => {
  switch (edit._tag) {
    case "AddNode":
      return has(definition, edit.name)
        ? Result.fail(`There is already a node ${edit.name}.`)
        : Result.succeed({ ...definition, nodes: { ...definition.nodes, [edit.name]: edit.node } })
    case "RemoveNode":
      return has(definition, edit.name)
        ? Result.succeed(withoutNode(definition, edit.name))
        : Result.fail(`There is no node ${edit.name}.`)
    case "Connect":
      return addEdge(definition, edit.edge)
    case "Cut":
      return removeEdge(definition, edit.edge)
  }
}

export const apply = (definition: Definition, edit: Edit): Result.Result<Definition, EditRefused> =>
  Result.mapError(step(definition, edit), (message) => new EditRefused({ edit, message }))

export const isWired = (definition: Definition): boolean =>
  definition.edges.every((edge) => has(definition, edge.from) && has(definition, edge.to))
