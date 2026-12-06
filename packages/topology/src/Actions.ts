import * as Action from "@storm/framework/Action.ts"
import { Schema } from "effect"
import { Graph, Mapping, Slice } from "./Graph.ts"

export const GetGraph = Action.query("GetGraph", {
  description: "The agent graph as the viewer may see it: nodes, their groups and the edges between them.",
  payload: Schema.Void,
  success: Graph,
  error: Schema.Never
})

export const WatchGraph = Action.stream("WatchGraph", {
  description: "The agent graph now, then again each time it changes.",
  payload: Schema.Void,
  success: Graph,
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

export const TopologyActions = Action.group(GetGraph, WatchGraph, ListSlices, GetMapping)
