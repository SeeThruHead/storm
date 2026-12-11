import { Events } from "./Events.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Duration, Option, Schema } from "effect"

export const Role = Schema.NonEmptyString.pipe(Schema.brand("Role"))

export type Role = typeof Role.Type

export const Level = Schema.NonEmptyString.pipe(Schema.brand("Level"))

export type Level = typeof Level.Type

export const ProcessName = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*$/)).pipe(Schema.brand("ProcessName"))

export type ProcessName = typeof ProcessName.Type

export const Boundary = Schema.Literals(["home", "work"])

export type Boundary = typeof Boundary.Type

const placed = { in: Schema.optionalKey(NodeName) }

export const Human = Schema.TaggedStruct("Human", { display: Schema.NonEmptyString })

export const Group = Schema.TaggedStruct("Group", {
  ...placed,
  display: Schema.NonEmptyString,
  level: Level,
  process: Schema.optionalKey(ProcessName),
  boundary: Boundary
})

export type Group = typeof Group.Type

export const Agent = Schema.TaggedStruct("Agent", {
  ...placed,
  role: Role,
  brief: Schema.optionalKey(Schema.NonEmptyString),
  workdir: Schema.optionalKey(Schema.NonEmptyString)
})

export const Pool = Schema.TaggedStruct("Pool", {
  ...placed,
  role: Role,
  size: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))
})

const isLeaseLength = (length: Duration.Duration): boolean => Duration.isFinite(length) && Duration.isPositive(length)

export const Lease = Schema.DurationFromString.check(Schema.makeFilter(isLeaseLength)).pipe(Schema.brand("Lease"))

export type Lease = typeof Lease.Type

export const Queue = Schema.TaggedStruct("Queue", {
  ...placed,
  display: Schema.NonEmptyString,
  lease: Schema.optionalKey(Lease)
})

export const Machine = Schema.TaggedStruct("Machine", { ...placed, display: Schema.NonEmptyString })

export const Schedule = Schema.TaggedStruct("Schedule", {
  ...placed,
  display: Schema.NonEmptyString,
  cron: Schema.NonEmptyString
})

export const Terminal = Schema.TaggedStruct("Terminal", { ...placed, owner: NodeName, display: Schema.NonEmptyString })

export const Window = Schema.TaggedStruct("Window", { ...placed, owner: NodeName })

export const Channel = Schema.TaggedStruct("Channel", { ...placed, display: Schema.NonEmptyString })

export const Node = Schema.Union([Human, Group, Agent, Pool, Queue, Machine, Schedule, Terminal, Window, Channel]).pipe(
  Schema.toTaggedUnion("_tag")
)

export type Node = typeof Node.Type

export const NodeKind = Schema.Literals([
  "Human",
  "Group",
  "Agent",
  "Pool",
  "Queue",
  "Machine",
  "Schedule",
  "Terminal",
  "Window",
  "Channel"
])

export type NodeKind = typeof NodeKind.Type

export const EdgeKind = Schema.Literals(["talks", "spawns", "takes", "opens", "wakes", "reports"])

export type EdgeKind = typeof EdgeKind.Type

export const Shown = Schema.Literals(["always", "on-request", "never"])

export type Shown = typeof Shown.Type

export const Edge = Schema.Struct({ kind: EdgeKind, from: NodeName, to: NodeName, shown: Schema.optionalKey(Shown) })

export type Edge = typeof Edge.Type

export const Definition = Schema.Struct({
  nodes: Schema.Record(NodeName, Node),
  edges: Schema.Array(Edge),
  events: Schema.optionalKey(Events)
})

export type Definition = typeof Definition.Type

export const Panel = Schema.Literals(["prs", "who", "queue"])

export type Panel = typeof Panel.Type

export const Process = Schema.Struct({
  name: ProcessName,
  display: Schema.NonEmptyString,
  roles: Schema.Array(Role),
  chat: Role,
  board: Schema.Array(Panel),
  who: Schema.NonEmptyString
})

export type Process = typeof Process.Type

export const Slice = Schema.Struct({
  node: NodeName,
  display: Schema.NonEmptyString,
  boundary: Boundary,
  process: Process
})

export type Slice = typeof Slice.Type

export const Placement = Schema.Struct({
  as: Schema.Literals(["entry", "rollup", "hidden", "card", "board", "attached"]),
  rollup: Schema.optionalKey(Schema.Literal("running")),
  size: Schema.optionalKey(Schema.Literal("short"))
})

export const Rule = Schema.Struct({
  when: Schema.Struct({
    level: Schema.optionalKey(Level),
    under: Schema.optionalKey(Level),
    kind: Schema.optionalKey(Schema.Array(NodeKind))
  }),
  place: Schema.Struct({
    sidebar: Schema.optionalKey(Placement),
    strip: Schema.optionalKey(Placement)
  })
})

export const Mapping = Schema.Struct({
  name: Schema.NonEmptyString,
  rules: Schema.Array(Rule)
})

export type Mapping = typeof Mapping.Type

export const Processes = Schema.Struct({
  fallback: ProcessName,
  known: Schema.Record(ProcessName, Process)
})

export type Processes = typeof Processes.Type

const processFor = (processes: Processes, group: Group): Option.Option<Process> =>
  Option.fromNullishOr(processes.known[group.process ?? processes.fallback])

const sliceOf = (processes: Processes, node: NodeName, group: Group): Option.Option<Slice> =>
  Option.map(processFor(processes, group), (process) => ({
    node,
    display: group.display,
    boundary: group.boundary,
    process
  }))

const isGroup = Node.isAnyOf(["Group"])

const isSlice = (node: Node): node is Group => isGroup(node) && node.level === "slice"

export const slicesOf = (definition: Definition, processes: Processes): ReadonlyArray<Slice> =>
  Object.entries(definition.nodes).flatMap(([name, node]) =>
    isSlice(node) ? Option.toArray(sliceOf(processes, NodeName.make(name), node)) : []
  )

export const empty: Definition = { nodes: {}, edges: [] }

const eventsOf = (left: Definition, right: Definition): { readonly events?: Events } =>
  left.events === undefined && right.events === undefined ? {} : { events: { ...left.events, ...right.events } }

export const merge = (left: Definition, right: Definition): Definition => ({
  nodes: { ...left.nodes, ...right.nodes },
  edges: [...left.edges, ...right.edges],
  ...eventsOf(left, right)
})

export class MappingUnsaved extends Schema.TaggedError<MappingUnsaved, { readonly brand: unique symbol }>()(
  "MappingUnsaved",
  { message: Schema.String }
) {}
