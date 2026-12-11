import { NodeName } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { ProcessName, Role, merge } from "./Definition.ts"
import { type Definition, type Edge, type EdgeKind, Node, type Processes } from "./Definition.ts"
import { decisionKind } from "./Events.ts"
import type { Events } from "./Events.ts"
import * as Structure from "./Structure.ts"

export const processName = ProcessName.make("pm-preset")

export const workers = 3

const parts = ["window", "pm", "lead", "workers", "room", "queue"] as const

type Part = (typeof parts)[number]

const partOf = (slice: NodeName, part: Part): NodeName => NodeName.make(`${slice}-${part}`)

const edge = (kind: EdgeKind, from: NodeName, to: NodeName): Edge => ({ kind, from, to })

export const events: Events = {
  [decisionKind]: {
    label: "Decision",
    description: "A design or technical choice an agent made: what, why, and what else it considered.",
    emittedBy: ["Agent"],
    marks: [Mark.make("fine"), Mark.make("question"), Mark.make("terrible")]
  }
}

export const team = (slice: NodeName, owner: NodeName): Definition => {
  const at = (part: Part) => partOf(slice, part)

  const nodes: ReadonlyArray<readonly [NodeName, Node]> = [
    [at("window"), Node.cases.Window.make({ in: slice, owner })],
    [at("pm"), Node.cases.Agent.make({ in: slice, role: Role.make("PM") })],
    [at("lead"), Node.cases.Agent.make({ in: slice, role: Role.make("lead") })],
    [at("workers"), Node.cases.Pool.make({ in: slice, role: Role.make("worker"), size: workers })],
    [at("room"), Node.cases.Channel.make({ in: slice, display: "team room" })],
    [at("queue"), Node.cases.Queue.make({ in: slice, display: "work queue" })]
  ]

  return {
    nodes: Object.fromEntries(nodes),
    edges: [
      edge("talks", at("window"), at("pm")),
      edge("talks", at("pm"), at("lead")),
      edge("spawns", at("lead"), at("workers")),
      edge("talks", at("lead"), at("queue")),
      edge("takes", at("workers"), at("queue")),
      edge("talks", at("pm"), at("room")),
      edge("talks", at("lead"), at("room")),
      edge("talks", at("workers"), at("room")),
      edge("reports", at("workers"), at("lead"))
    ],
    events
  }
}

const isGroup = Node.isAnyOf(["Group"])

const runsPreset = (processes: Processes, node: Node): boolean =>
  isGroup(node) && node.level === "slice" && (node.process ?? processes.fallback) === processName

const isBare = (definition: Definition, slice: NodeName): boolean => {
  if (Structure.members(Structure.of(definition), slice).length > 0) return false

  return parts.every((part) => !Object.hasOwn(definition.nodes, partOf(slice, part)))
}

const ownEventsWin = (definition: Definition, grown: Definition): Definition =>
  definition.events === undefined ? grown : { ...grown, events: { ...grown.events, ...definition.events } }

export const expand = (definition: Definition, processes: Processes, owner: NodeName): Definition =>
  ownEventsWin(
    definition,
    Object.entries(definition.nodes)
      .filter(([, node]) => runsPreset(processes, node))
      .map(([name]) => NodeName.make(name))
      .filter((slice) => isBare(definition, slice))
      .reduce((grown, slice) => merge(grown, team(slice, owner)), definition)
  )
