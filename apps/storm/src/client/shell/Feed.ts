import { Effect, Layer, Stream } from "effect"
import { Live } from "./Live.ts"
import { reconnecting } from "./Reconnect.ts"
import { isMessageSent } from "./Thread.ts"
import { StormApi } from "./StormApi.ts"

const kept = <A, E>(name: string, work: Effect.Effect<A, E>) =>
  work.pipe(
    Effect.tapCause((cause) => Effect.logWarning(`${name} stopped, trying again`, cause)),
    Effect.retry(reconnecting),
    Effect.forkScoped
  )

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const { call } = yield* StormApi
    const live = yield* Live

    yield* kept("WatchGraph", Stream.runForEach(call("WatchGraph", undefined), live.commands.graphChanged))
    yield* kept(
      "WatchFlow",
      Stream.runForEach(Stream.filter(call("WatchFlow", undefined), isMessageSent), live.commands.messageSeen)
    )
    yield* kept("WatchStatuses", Stream.runForEach(call("WatchStatuses", undefined), live.commands.statusChanged))
    yield* kept("GetMapping", Effect.flatMap(call("GetMapping", undefined), live.commands.mappingLoaded))
    yield* kept("ListProcesses", Effect.flatMap(call("ListProcesses", undefined), live.commands.processesLoaded))
    yield* kept("ListTerminals", Effect.flatMap(call("ListTerminals", {}), live.commands.terminalsLoaded))
  })
)
