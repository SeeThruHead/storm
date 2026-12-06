import { Schema } from "effect"
import * as Action from "./Action.ts"
import { Figure } from "./Figures.ts"

export const WatchPerformance = Action.stream("WatchPerformance", {
  description:
    "The server's measured figures each second: RPC handler time, message latency per edge and agent turn time, each with p50, p95 and max over its recent samples.",
  payload: Schema.Void,
  success: Schema.Array(Figure),
  error: Schema.Never
})

export const PerformanceActions = Action.group(WatchPerformance)
