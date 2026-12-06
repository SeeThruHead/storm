import { Node } from "@storm/graph/Definition.ts"
import type { Definition, EdgeKind, NodeKind } from "@storm/graph/Definition.ts"
import { AddNode, ChangeNode, Edit } from "@storm/graph/Edit.ts"
import type { WaitingAt } from "@storm/graph/Waiting.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import type { Status } from "@storm/sessions/Session.ts"
import { Result, Schema } from "effect"

export const EditorForm = Schema.Literals(["none", "add", "connect"])
export type EditorForm = typeof EditorForm.Type

export const Undo = Schema.Struct({ label: Schema.String, edits: Schema.NonEmptyArray(Edit) })
export type Undo = typeof Undo.Type

export const Asking = Schema.Struct({ node: NodeName, reasons: Schema.Array(Schema.String) })
export type Asking = typeof Asking.Type

export const Editor = Schema.Struct({
  selected: Schema.NullOr(NodeName),
  form: EditorForm,
  asking: Schema.NullOr(Asking),
  notice: Schema.String,
  undo: Schema.Array(Undo)
})
export type Editor = typeof Editor.Type

export const idle: Editor = { selected: null, form: "none", asking: null, notice: "", undo: [] }

export const edgeWords: Readonly<Record<EdgeKind, string>> = {
  talks: "talks to",
  spawns: "can start",
  takes: "takes work from",
  opens: "opens",
  wakes: "wakes",
  reports: "reports to"
}

export const kindWords: Readonly<Record<NodeKind, string>> = {
  Human: "person",
  Group: "team",
  Agent: "agent",
  Pool: "pool of agents",
  Queue: "queue",
  Machine: "state machine",
  Schedule: "schedule",
  Terminal: "terminal",
  Window: "window",
  Channel: "channel"
}

export const addable: ReadonlyArray<NodeKind> = ["Agent", "Queue", "Human"]

export type Listed = { readonly name: NodeName; readonly kind: NodeKind; readonly group: string }

const groupOf = (node: Node): string => ("in" in node ? (node.in ?? "") : "")

export const listed = (graph: Definition): ReadonlyArray<Listed> =>
  Object.entries(graph.nodes)
    .map(([name, node]) => ({ name: NodeName.make(name), kind: node._tag, group: groupOf(node) }))
    .toSorted((left, right) => left.group.localeCompare(right.group) || left.name.localeCompare(right.name))

export const groups = (graph: Definition): ReadonlyArray<{ readonly name: NodeName; readonly display: string }> =>
  Object.entries(graph.nodes).flatMap(([name, node]) =>
    node._tag === "Group" ? [{ name: NodeName.make(name), display: node.display }] : []
  )

export const moved = (list: ReadonlyArray<Listed>, selected: NodeName | null, by: -1 | 1): NodeName | null => {
  const at = list.findIndex((one) => one.name === selected)
  if (at === -1) return list[0]?.name ?? null

  return list[Math.min(Math.max(at + by, 0), list.length - 1)]?.name ?? selected
}

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`

const isBusy = (status: Status | undefined): boolean =>
  status?.state === "working" || status?.state === "churning" || status?.state === "starting"

export const reasonsToAsk = (name: NodeName, waiting: WaitingAt, status: Status | undefined): ReadonlyArray<string> => [
  ...(waiting.letters > 0 ? [`${name} has ${plural(waiting.letters, "letter", "letters")} waiting`] : []),
  ...(waiting.items > 0 ? [`${name} holds ${plural(waiting.items, "item", "items")}`] : []),
  ...(isBusy(status) ? [`${name} is ${status?.state ?? "working"} right now`] : [])
]

export type Fields = Readonly<Record<string, string>>

const given = (fields: Fields, key: string): string => (fields[key] ?? "").trim()

const optional = (fields: Fields, key: string): Readonly<Record<string, string>> =>
  given(fields, key) === "" ? {} : { [key]: given(fields, key) }

const placedIn = (fields: Fields): Readonly<Record<string, string>> =>
  given(fields, "in") === "" ? {} : { in: given(fields, "in") }

const decodeNode = Schema.decodeUnknownResult(Node)

const encodeNode = Schema.encodeResult(Node)

const failure = (what: string) => (): string => `That ${what} is not valid: check every field.`

const nodeFor = (kind: string, fields: Fields): Result.Result<Node, string> => {
  if (kind === "Agent")
    return Result.mapError(
      decodeNode({
        _tag: "Agent",
        ...placedIn(fields),
        role: given(fields, "role"),
        ...optional(fields, "brief"),
        ...optional(fields, "workdir")
      }),
      failure("agent")
    )
  if (kind === "Queue")
    return Result.mapError(
      decodeNode({ _tag: "Queue", ...placedIn(fields), display: given(fields, "display") || given(fields, "name") }),
      failure("queue")
    )

  return Result.mapError(
    decodeNode({ _tag: "Human", display: given(fields, "display") || given(fields, "name") }),
    failure("person")
  )
}

const decodeName = Schema.decodeUnknownResult(NodeName)

export const addition = (fields: Fields): Result.Result<Edit, string> =>
  Result.flatMap(
    Result.mapError(decodeName(given(fields, "name")), () => "A name is lowercase letters, digits and dashes."),
    (name) => Result.map(nodeFor(given(fields, "kind"), fields), (node) => AddNode.make({ name, node }))
  )

const decodeEdge = Schema.decodeUnknownResult(Edit)

export const connection = (fields: Fields): Result.Result<Edit, string> =>
  Result.mapError(
    decodeEdge({
      _tag: "Connect",
      edge: { kind: given(fields, "kind"), from: given(fields, "from"), to: given(fields, "to") }
    }),
    () => "Pick where the edge starts, how, and where it goes."
  )

export type Field = { readonly key: string; readonly label: string; readonly value: string }

const field = (key: string, label: string, value: string | undefined): Field => ({ key, label, value: value ?? "" })

export const fieldsOf = (node: Node): ReadonlyArray<Field> => {
  if (node._tag === "Agent")
    return [
      field("role", "Role", node.role),
      field("brief", "Brief", node.brief),
      field("workdir", "Folder", node.workdir)
    ]
  if (node._tag === "Group") return [field("display", "Name", node.display), field("process", "Process", node.process)]
  if (node._tag === "Window" || node._tag === "Terminal") return []
  if (node._tag === "Pool") return [field("role", "Role", node.role)]

  return [field("display", "Name", node.display)]
}

const changedFrom = (node: Node, encoded: object, fields: Fields): unknown => {
  const keys = fieldsOf(node).map((one) => one.key)
  const kept = Object.fromEntries(Object.entries(encoded).filter(([key]) => !keys.includes(key)))
  const filled = Object.fromEntries(
    keys.flatMap((key) => (given(fields, key) === "" ? [] : [[key, given(fields, key)]]))
  )

  return { ...kept, ...filled }
}

export const change = (name: NodeName, node: Node, fields: Fields): Result.Result<Edit, string> =>
  Result.map(
    Result.mapError(
      Result.flatMap(encodeNode(node), (encoded) => decodeNode(changedFrom(node, encoded, fields))),
      () => `Those values do not fit a ${kindWords[node._tag]}.`
    ),
    (changed) => ChangeNode.make({ name, node: changed })
  )

export const said = (edit: Edit): string => {
  switch (edit._tag) {
    case "AddNode":
      return `added ${edit.name}`
    case "RemoveNode":
      return `removed ${edit.name}`
    case "Connect":
      return `connected ${edit.edge.from} to ${edit.edge.to}`
    case "Cut":
      return `cut ${edit.edge.from} from ${edit.edge.to}`
    case "ChangeNode":
      return `changed ${edit.name}`
  }
}
