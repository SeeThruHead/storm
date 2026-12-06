import * as Action from "@storm/framework/Action.ts"
import { Schema } from "effect"
import { Definition, Mapping, Processes, Slice } from "./Definition.ts"
import { Edit, EditRefused } from "./Edit.ts"
import { Flow } from "./Flow.ts"

export const GetGraph = Action.query("GetGraph", {
  description: "The graph as it is instantiated now: its nodes, their groups and the edges messages travel along.",
  payload: Schema.Void,
  success: Definition,
  error: Schema.Never
})

export const WatchGraph = Action.stream("WatchGraph", {
  description: "The graph now, then again each time it is rewired.",
  payload: Schema.Void,
  success: Definition,
  error: Schema.Never
})

export const ListSlices = Action.query("ListSlices", {
  description: "Every slice with the process it runs and which side of the work and home boundary it is on.",
  payload: Schema.Void,
  success: Schema.Array(Slice),
  error: Schema.Never
})

export const GetMapping = Action.query("GetMapping", {
  description: "The mapping that places each graph node on the screen.",
  payload: Schema.Void,
  success: Mapping,
  error: Schema.Never
})

export const ListProcesses = Action.query("ListProcesses", {
  description: "The processes a slice can run, and the one a slice runs when it names none.",
  payload: Schema.Void,
  success: Processes,
  error: Schema.Never
})

export const ApplyEdit = Action.command("ApplyEdit", {
  description:
    "Rewire the graph: bring a node up or take it down, connect or cut an edge. The wiring is the permission.",
  payload: Schema.Struct({ edit: Edit }),
  success: Definition,
  error: EditRefused
})

export const WatchFlow = Action.stream("WatchFlow", {
  description:
    "What moves through the graph as it happens: messages along edges, items enqueued and taken, machine states, nodes up, asleep and down.",
  payload: Schema.Void,
  success: Flow,
  error: Schema.Never
})

export const GraphActions = Action.group(
  GetGraph,
  WatchGraph,
  ListSlices,
  GetMapping,
  ListProcesses,
  ApplyEdit,
  WatchFlow
)
