import { NodeName } from "@storm/kernel/Ids.ts"
import { Option, Result, Schema } from "effect"
import { Definition, Edge, Node } from "./Definition.ts"
import * as Structure from "./Structure.ts"

export const AddNode = Schema.TaggedStruct("AddNode", { name: NodeName, node: Node })
export const RemoveNode = Schema.TaggedStruct("RemoveNode", { name: NodeName })
export const Connect = Schema.TaggedStruct("Connect", { edge: Edge })
export const Cut = Schema.TaggedStruct("Cut", { edge: Edge })
export const ChangeNode = Schema.TaggedStruct("ChangeNode", { name: NodeName, node: Node })

export const Edit = Schema.Union([AddNode, RemoveNode, Connect, Cut, ChangeNode]).pipe(Schema.toTaggedUnion("_tag"))

export type Edit = typeof Edit.Type

export class EditRefused extends Schema.TaggedError<EditRefused, { readonly brand: unique symbol }>()("EditRefused", {
  edit: Edit,
  message: Schema.String
}) {}

const has = (definition: Definition, name: NodeName): boolean => Object.hasOwn(definition.nodes, name)

const nodeOf = (definition: Definition, name: NodeName): Option.Option<Node> =>
  has(definition, name) ? Option.fromNullishOr(definition.nodes[name]) : Option.none()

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

const addEdge = (definition: Definition, edge: Edge): Result.Result<Definition, string> =>
  definition.edges.some(sameEdge(edge))
    ? Result.fail(`${edge.from} already ${edge.kind} ${edge.to}.`)
    : Result.succeed({ ...definition, edges: [...definition.edges, edge] })

const removeEdge = (definition: Definition, edge: Edge): Result.Result<Definition, string> =>
  definition.edges.some(sameEdge(edge))
    ? Result.succeed({ ...definition, edges: definition.edges.filter((other) => !sameEdge(edge)(other)) })
    : Result.fail(`${edge.from} does not ${edge.kind} ${edge.to}.`)

const changeNode = (definition: Definition, name: NodeName, node: Node): Result.Result<Definition, string> => {
  const before = nodeOf(definition, name)

  if (Option.isNone(before)) return Result.fail(`There is no node ${name}.`)

  if (!Node.isAnyOf([before.value._tag])(node)) return Result.fail(`${name} is a ${before.value._tag} and stays one.`)

  return Result.succeed({ ...definition, nodes: { ...definition.nodes, [name]: node } })
}

const step = (definition: Definition, edit: Edit): Result.Result<Definition, string> =>
  Edit.match(edit, {
    AddNode: (add) =>
      has(definition, add.name)
        ? Result.fail(`There is already a node ${add.name}.`)
        : Result.succeed({ ...definition, nodes: { ...definition.nodes, [add.name]: add.node } }),
    RemoveNode: (remove) =>
      has(definition, remove.name)
        ? Result.succeed(withoutNode(definition, remove.name))
        : Result.fail(`There is no node ${remove.name}.`),
    Connect: (connect) => addEdge(definition, connect.edge),
    Cut: (cut) => removeEdge(definition, cut.edge),
    ChangeNode: (change) => changeNode(definition, change.name, change.node)
  })

const added = (before: Definition, after: Definition): ReadonlyArray<string> => {
  const had = Structure.refusals(before).map(Structure.said)

  return Structure.refusals(after)
    .map(Structure.said)
    .filter((problem) => !had.includes(problem))
}

const sound = (before: Definition, after: Definition): Result.Result<Definition, string> => {
  const [first] = added(before, after)

  return first === undefined ? Result.succeed(after) : Result.fail(first)
}

export const apply = (definition: Definition, edit: Edit): Result.Result<Definition, EditRefused> =>
  Result.mapError(
    Result.flatMap(step(definition, edit), (after) => sound(definition, after)),
    (message) => new EditRefused({ edit, message })
  )

export const applyAll = (definition: Definition, edits: ReadonlyArray<Edit>): Result.Result<Definition, EditRefused> =>
  edits.reduce<Result.Result<Definition, EditRefused>>(
    (result, edit) => Result.flatMap(result, (current) => apply(current, edit)),
    Result.succeed(definition)
  )

const restored = (before: Definition, name: NodeName): ReadonlyArray<Edit> =>
  Option.match(nodeOf(before, name), {
    onNone: () => [],
    onSome: (node) => [
      AddNode.make({ name, node }),
      ...before.edges.filter(touches(name)).map((edge) => Connect.make({ edge }))
    ]
  })

export const inverse = (before: Definition, edit: Edit): ReadonlyArray<Edit> =>
  Edit.match(edit, {
    AddNode: (add): ReadonlyArray<Edit> => [RemoveNode.make({ name: add.name })],
    RemoveNode: (remove) => restored(before, remove.name),
    Connect: (connect) => [Cut.make({ edge: connect.edge })],
    Cut: (cut) => [Connect.make({ edge: cut.edge })],
    ChangeNode: (change) =>
      Option.match(nodeOf(before, change.name), {
        onNone: () => [],
        onSome: (node) => [ChangeNode.make({ name: change.name, node })]
      })
  })

export const isWired = (definition: Definition): boolean => Structure.refusals(definition).length === 0

type Undoing = { readonly definition: Definition; readonly undo: ReadonlyArray<ReadonlyArray<Edit>> }

export const inverseAll = (before: Definition, edits: ReadonlyArray<Edit>): ReadonlyArray<Edit> =>
  edits
    .reduce<Undoing>(
      (so, edit) => ({
        definition: Result.getOrElse(apply(so.definition, edit), () => so.definition),
        undo: [inverse(so.definition, edit), ...so.undo]
      }),
      { definition: before, undo: [] }
    )
    .undo.flat()
