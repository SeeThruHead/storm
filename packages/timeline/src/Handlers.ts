import { Effect, Option } from "effect"
import { TimelineActions } from "./Actions.ts"
import { Timeline } from "./Timeline.ts"

export const handlers = TimelineActions.toLayer(
  Effect.gen(function* () {
    const timeline = yield* Timeline

    return TimelineActions.of({
      ListFacts: ({ filter }) => timeline.facts(filter),
      WatchFacts: ({ filter, fromNow }) =>
        fromNow === true ? timeline.factsFromNow(filter) : timeline.factsLive(filter),
      FactsPage: ({ filter, before }) => timeline.page(filter, Option.fromNullishOr(before))
    })
  })
)
