import { Effect, Option } from "effect"
import { TimelineActions } from "./Actions.ts"
import type { WatchFacts } from "./Actions.ts"
import { Timeline } from "./Timeline.ts"

const watched = (timeline: typeof Timeline.Service, payload: typeof WatchFacts.payloadSchema.Type) => {
  if (payload.after !== undefined) return timeline.factsAfter(payload.filter, payload.after)

  if (payload.fromNow === true) return timeline.factsFromNow(payload.filter)

  return timeline.factsLive(payload.filter)
}

export const handlers = TimelineActions.toLayer(
  Effect.gen(function* () {
    const timeline = yield* Timeline

    return TimelineActions.of({
      ListFacts: ({ filter }) => timeline.facts(filter),
      WatchFacts: (payload) => watched(timeline, payload),
      FactsPage: ({ filter, before }) => timeline.page(filter, Option.fromNullishOr(before))
    })
  })
)
