import { Flow } from "@storm/graph/Flow.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import type { TranscriptEntry } from "@storm/sessions/Session.ts"
import { Effect, Layer, Option, Predicate, Stream } from "effect"
import type { RpcClientError } from "effect/rpc"
import { chatAgent } from "./Derive.ts"
import { Live } from "./Live.ts"
import { reconnecting } from "./Reconnect.ts"
import { noTranscript } from "./Thread.ts"
import type { Transcript } from "./Thread.ts"
import { StormApi } from "./StormApi.ts"

const kept = <A, E>(name: string, work: Effect.Effect<A, E>) =>
  work.pipe(
    Effect.tapCause((cause) => Effect.logWarning(`${name} stopped, trying again`, cause)),
    Effect.retry(reconnecting),
    Effect.forkScoped
  )

const appended = (seen: Transcript, batch: ReadonlyArray<TranscriptEntry>): Transcript => ({
  ...seen,
  entries: [...seen.entries, ...batch]
})

const transcriptOf = (
  call: StormApi["Service"]["call"],
  agent: NodeName | null
): Stream.Stream<Transcript, RpcClientError.RpcClientError> => {
  const empty: Transcript = { ...noTranscript, agent }

  if (agent === null) return Stream.make(empty)

  return Stream.unwrap(
    Effect.map(call("ListSessions", { agent }), (sessions) =>
      Option.match(Option.fromNullishOr(sessions[0]), {
        onNone: () => Stream.make(empty),
        onSome: (session) =>
          call("WatchTranscriptBatches", { session: session.id }).pipe(
            Stream.scan((): Transcript => ({ ...empty, session: session.id }), appended),
            Stream.drop(1)
          )
      })
    )
  ).pipe(
    Stream.catchIf(
      (error) => !Predicate.isTagged(error, "RpcClientError"),
      () => Stream.make(empty)
    )
  )
}

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const { call } = yield* StormApi
    const live = yield* Live

    yield* kept("WatchGraph", Stream.runForEach(call("WatchGraph", undefined), live.commands.graphChanged))
    yield* kept(
      "WatchFlow",
      Stream.runForEach(
        Stream.filter(call("WatchFlow", undefined), Flow.isAnyOf(["MessageSent"])),
        live.commands.messageSeen
      )
    )
    yield* kept("ListRecentMessages", Effect.flatMap(call("ListRecentMessages", undefined), live.commands.messagesSent))
    yield* kept("WatchStatuses", Stream.runForEach(call("WatchStatuses", undefined), live.commands.statusChanged))
    yield* kept(
      "WatchTranscript",
      live.state.changes.pipe(
        Stream.map((state) => Option.getOrNull(chatAgent(state))),
        Stream.changes,
        Stream.switchMap((agent) => transcriptOf(call, agent)),
        Stream.runForEach(live.commands.transcriptSeen)
      )
    )
    yield* kept("WatchMapping", Stream.runForEach(call("WatchMapping", undefined), live.commands.mappingLoaded))
    yield* kept("WatchPreferences", Stream.runForEach(call("WatchPreferences", {}), live.commands.preferencesLoaded))
    yield* kept("ListProcesses", Effect.flatMap(call("ListProcesses", undefined), live.commands.processesLoaded))
    yield* kept("ListTerminals", Effect.flatMap(call("ListTerminals", {}), live.commands.terminalsLoaded))
  })
)
