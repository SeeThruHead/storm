import * as Action from "@storm/framework/Action.ts"
import { Schema } from "effect"
import { Counts } from "./Counts.ts"
import { Fact, FactFilter, FactSeq } from "./Fact.ts"

export const TimelineCursor = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(Schema.brand("TimelineCursor"))

export type TimelineCursor = typeof TimelineCursor.Type

export const ListFacts = Action.query("ListFacts", {
  description: "What happened, newest first, filtered by kind, slice, agent and time.",
  payload: Schema.Struct({ filter: FactFilter }),
  success: Schema.Array(Fact),
  error: Schema.Never
})

export const WatchFacts = Action.stream("WatchFacts", {
  description:
    "The facts that match the filter, oldest first, then each new one as it happens; with fromNow, only the new ones; with after, those past that log position, then each new one.",
  payload: Schema.Struct({
    filter: FactFilter,
    fromNow: Schema.optionalKey(Schema.Boolean),
    after: Schema.optionalKey(FactSeq)
  }),
  success: Fact,
  error: Schema.Never
})

export const Page = Schema.Struct({
  facts: Schema.Array(Fact),
  older: Schema.optionalKey(TimelineCursor),
  counts: Schema.optionalKey(Counts),
  countedTo: Schema.optionalKey(FactSeq)
})

export type Page = typeof Page.Type

export const FactsPage = Action.query("FactsPage", {
  description:
    "One page of what happened, newest first, from before the cursor; older is where the next page starts, absent at the beginning. The first page also carries the counts by kind, actor and slice.",
  payload: Schema.Struct({ filter: FactFilter, before: Schema.optionalKey(TimelineCursor) }),
  success: Page,
  error: Schema.Never
})

export const TimelineActions = Action.group(ListFacts, WatchFacts, FactsPage)
