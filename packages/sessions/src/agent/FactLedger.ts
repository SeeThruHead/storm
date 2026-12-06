import { FactId, NodeName, SessionId, generateId } from "@storm/kernel/Ids.ts"
import { FactKind } from "@storm/primitives/Fact.ts"
import type { StoredFact } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { ProjectionName } from "@storm/primitives/Projection.ts"
import * as Projection from "@storm/primitives/Projection.ts"
import { DateTime, Effect, Layer, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { LetterId, SessionLedger } from "./AgentSession.ts"
import { ClaudeSessionId } from "./ClaudeCode.ts"

export const sessionStarted = FactKind.make("agent.session-started")
export const letterBegun = FactKind.make("agent.letter-begun")

export const SessionStarted = Schema.Struct({ agent: NodeName, session: ClaudeSessionId })
export const LetterBegun = Schema.Struct({ agent: NodeName, letter: LetterId })

const Ledger = Schema.Struct({
  sessions: Schema.Record(NodeName, ClaudeSessionId),
  letters: Schema.Record(NodeName, LetterId)
})
type Ledger = typeof Ledger.Type

const decodeSession = Schema.decodeUnknownOption(Schema.toCodecJson(SessionStarted))
const decodeLetter = Schema.decodeUnknownOption(Schema.toCodecJson(LetterBegun))
const encodeSession = Schema.encodeEffect(Schema.toCodecJson(SessionStarted))
const encodeLetter = Schema.encodeEffect(Schema.toCodecJson(LetterBegun))

const withSession = (ledger: Ledger, fact: StoredFact): Ledger =>
  Option.match(decodeSession(fact.data), {
    onNone: () => ledger,
    onSome: ({ agent, session }) => ({ ...ledger, sessions: { ...ledger.sessions, [agent]: session } })
  })

const withLetter = (ledger: Ledger, fact: StoredFact): Ledger =>
  Option.match(decodeLetter(fact.data), {
    onNone: () => ledger,
    onSome: ({ agent, letter }) => ({ ...ledger, letters: { ...ledger.letters, [agent]: letter } })
  })

const step = (ledger: Ledger, fact: StoredFact): Ledger => {
  if (fact.kind === sessionStarted) return withSession(ledger, fact)
  if (fact.kind === letterBegun) return withLetter(ledger, fact)

  return ledger
}

export const projection = Projection.make({
  name: ProjectionName.make("agent-ledger"),
  state: Schema.toCodecJson(Ledger),
  initial: { sessions: {}, letters: {} },
  step
})

export const layer = Layer.effect(
  SessionLedger,
  Effect.gen(function* () {
    const log = yield* FactLog
    const random = yield* SecureRandom.SecureRandom
    const read = log.state(projection).pipe(Effect.orDie)

    const append = (kind: FactKind, data: Schema.Json) =>
      Effect.gen(function* () {
        const id = yield* generateId(FactId)
        const at = yield* DateTime.now

        yield* log.append([{ id, at, kind, data }])
      }).pipe(Effect.orDie, Effect.provideService(SecureRandom.SecureRandom, random))

    const recordSession = Effect.fn("FactLedger.recordSession")(function* (agent: NodeName, session: ClaudeSessionId) {
      const ledger = yield* read
      if (ledger.sessions[agent] === session) return

      const data = yield* encodeSession({ agent, session }).pipe(Effect.orDie)
      yield* append(sessionStarted, data)
    })

    const recordLetter = Effect.fn("FactLedger.recordLetter")(function* (agent: NodeName, letter: LetterId) {
      const data = yield* encodeLetter({ agent, letter }).pipe(Effect.orDie)

      yield* append(letterBegun, data)
    })

    return SessionLedger.of({
      session: (agent) => read.pipe(Effect.map((ledger) => Option.fromNullishOr(ledger.sessions[agent]))),
      recordSession,
      lastLetter: (agent) => read.pipe(Effect.map((ledger) => Option.fromNullishOr(ledger.letters[agent]))),
      recordLetter
    })
  })
)

export const Started = Schema.Struct({ agent: NodeName, claude: ClaudeSessionId, at: Schema.DateTimeUtc })
export type Started = typeof Started.Type

const StartedSessions = Schema.Record(SessionId, Started)
type StartedSessions = typeof StartedSessions.Type

const readSessionId = Schema.decodeUnknownOption(SessionId)

const withStarted = (sessions: StartedSessions, fact: StoredFact): StartedSessions =>
  Option.match(Option.all([readSessionId(fact.id), decodeSession(fact.data)]), {
    onNone: () => sessions,
    onSome: ([id, { agent, session }]) => ({ ...sessions, [id]: { agent, claude: session, at: fact.at } })
  })

export const startedSessions = Projection.make({
  name: ProjectionName.make("agent-sessions-started"),
  state: Schema.toCodecJson(StartedSessions),
  initial: {},
  step: (sessions: StartedSessions, fact: StoredFact) =>
    fact.kind === sessionStarted ? withStarted(sessions, fact) : sessions
})
