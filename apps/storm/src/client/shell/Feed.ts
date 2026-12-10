import type { NodeName } from "@storm/kernel/Ids.ts"
import type { TranscriptEntry } from "@storm/sessions/Session.ts"
import { Duration, Effect, Layer, Option, Stream } from "effect"
import type { RpcClientError } from "effect/rpc"
import { chatAgent } from "./Derive.ts"
import { Live } from "./Live.ts"
import { reconnecting } from "./Reconnect.ts"
import { isMessageSent, noTranscript } from "./Thread.ts"
import type { Transcript } from "./Thread.ts"
import { StormApi } from "./StormApi.ts"

const kept = <A, E>(name: string, work: Effect.Effect<A, E>) =>
  work.pipe(
    Effect.tapCause((cause) => Effect.logWarning(`${name} stopped, trying again`, cause)),
    Effect.retry(reconnecting),
    Effect.forkScoped
  )

const arrivedTogether = 2000

const gathering = Duration.millis(300)

const quietFor = Duration.millis(400)

type Heard = { readonly real: boolean; readonly transcript: Transcript }

const keptReal = (seenReal: boolean, next: Heard): readonly [boolean, ReadonlyArray<Transcript>] => {
  if (next.real) return [true, [next.transcript]]
  return [seenReal, seenReal ? [] : [next.transcript]]
}

const loadedOnce = <E>(nothing: Transcript, transcripts: Stream.Stream<Transcript, E>): Stream.Stream<Transcript, E> =>
  Stream.merge(
    Stream.map(transcripts, (transcript): Heard => ({ real: true, transcript })),
    Stream.fromEffect(Effect.as(Effect.sleep(quietFor), { real: false, transcript: nothing }))
  ).pipe(Stream.mapAccum(() => false, keptReal))

const appended = (seen: Transcript, entry: TranscriptEntry): Transcript => ({
  ...seen,
  entries: [...seen.entries, entry]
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
          loadedOnce(
            { ...empty, session: session.id },
            call("WatchTranscript", { session: session.id }).pipe(
              Stream.groupedWithin(arrivedTogether, gathering),
              Stream.scan(
                (): Transcript => ({ ...empty, session: session.id }),
                (transcript, entries) => entries.reduce(appended, transcript)
              ),
              Stream.drop(1)
            )
          )
      })
    )
  ).pipe(
    Stream.catchIf(
      (error) => error._tag !== "RpcClientError",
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
      Stream.runForEach(Stream.filter(call("WatchFlow", undefined), isMessageSent), live.commands.messageSeen)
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
