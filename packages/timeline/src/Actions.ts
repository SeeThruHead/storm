import * as Action from "@storm/framework/Action.ts"
import { Schema } from "effect"
import { Fact, FactFilter } from "./Fact.ts"

export const ListFacts = Action.query("ListFacts", {
  description: "What happened, newest first, filtered by kind, slice, agent and time.",
  payload: Schema.Struct({ filter: FactFilter }),
  success: Schema.Array(Fact),
  error: Schema.Never
})

export const WatchFacts = Action.stream("WatchFacts", {
  description: "The facts that match the filter, oldest first, then each new one as it happens.",
  payload: Schema.Struct({ filter: FactFilter }),
  success: Fact,
  error: Schema.Never
})

export const TimelineActions = Action.group(ListFacts, WatchFacts)
