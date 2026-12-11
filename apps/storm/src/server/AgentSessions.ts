import { Node } from "@storm/graph/Definition.ts"
import type { Actor } from "@storm/kernel/Actor.ts"
import { Graph } from "@storm/graph/Graph.ts"
import type { Definition } from "@storm/graph/Definition.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import type { EntryId, MachineName, SessionId } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import {
  AgentNotFound,
  AlreadyAnswered,
  NoSuchQuestion,
  NoSuchRequest,
  NotWiredToWindow,
  SessionNotFound,
  TranscriptEntry
} from "@storm/sessions/Session.ts"
import type { AnswerRefused, SecretRefused, SessionSummary, Status } from "@storm/sessions/Session.ts"
import { Sessions } from "@storm/sessions/Sessions.ts"
import { batches } from "@storm/sessions/Batches.ts"
import { Asks, LetterUndelivered, Letters } from "@storm/sessions/agent/Asks.ts"
import type { AlreadySettled, NotAsked } from "@storm/sessions/agent/Asks.ts"
import * as ClaudeTranscript from "@storm/sessions/agent/ClaudeTranscript.ts"
import * as FactLedger from "@storm/sessions/agent/FactLedger.ts"
import { DateTime, Effect, FileSystem, Layer, Option, Path, Predicate, type Redacted, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { AgentStates } from "./AgentStates.ts"
import type { Board } from "./AgentStates.ts"

export type Options = {
  readonly home: string
  readonly machine: MachineName
}

type Conversations = Readonly<Record<NodeName, FactLedger.Conversation>>

const agentsIn = (graph: Definition): ReadonlyArray<NodeName> =>
  Object.entries(graph.nodes).flatMap(([name, node]) => (Node.isAnyOf(["Agent"])(node) ? [NodeName.make(name)] : []))

const sessionOf = (conversations: Conversations, agent: NodeName) =>
  Option.match(Option.fromNullishOr(conversations[agent]), {
    onNone: () => ({}),
    onSome: (conversation) => ({ session: conversation.id })
  })

const statusOf =
  (board: Board, conversations: Conversations, now: DateTime.Utc) =>
  (agent: NodeName): Status => ({
    agent,
    ...(board[agent] ?? { state: "asleep", note: "", since: now }),
    ...sessionOf(conversations, agent)
  })

const windowsIn = (graph: Definition): ReadonlyArray<NodeName> =>
  Object.entries(graph.nodes).flatMap(([name, node]) => (Node.isAnyOf(["Window"])(node) ? [NodeName.make(name)] : []))

const undelivered = (agent: NodeName) =>
  new LetterUndelivered({ agent, message: `No window has an edge to ${agent}, so the letter could not be sent.` })

const lettersThrough = (graph: Graph["Service"], by: Actor) =>
  Letters.of({
    send: (agent, text) =>
      graph.definition.pipe(
        Effect.flatMap((definition) =>
          Effect.firstSuccessOf([
            ...windowsIn(definition).map((window) => graph.sendFromWindowTo(window, agent, text, by)),
            Effect.fail(undelivered(agent))
          ])
        ),
        Effect.asVoid,
        Effect.mapError(() => undelivered(agent))
      )
  })

const notWired = (session: SessionId, agent: NodeName) =>
  new NotWiredToWindow({
    session,
    agent,
    message: `${agent} isn't wired to your window, so a late answer can't reach it; answer through its lead.`
  })

const answerRefusal =
  (session: SessionId, question: EntryId) =>
  (error: NotAsked | AlreadySettled | LetterUndelivered): AnswerRefused => {
    if (Predicate.isTagged(error, "NotAsked")) return new NoSuchQuestion({ session, question, message: error.message })

    if (Predicate.isTagged(error, "AlreadySettled"))
      return new AlreadyAnswered({ session, entry: question, message: error.message })

    return notWired(session, error.agent)
  }

const secretRefusal =
  (session: SessionId, request: EntryId) =>
  (error: NotAsked | AlreadySettled | LetterUndelivered): SecretRefused => {
    if (Predicate.isTagged(error, "NotAsked")) return new NoSuchRequest({ session, request, message: error.message })

    if (Predicate.isTagged(error, "AlreadySettled"))
      return new AlreadyAnswered({ session, entry: request, message: error.message })

    return notWired(session, error.agent)
  }

const owning = (conversations: Conversations, session: SessionId) =>
  Option.fromNullishOr(Object.values(conversations).find((conversation) => conversation.id === session))

export const layer = (options: Options) =>
  Layer.effect(
    Sessions,
    Effect.gen(function* () {
      const graph = yield* Graph
      const log = yield* FactLog
      const states = yield* AgentStates
      const asks = yield* Asks
      const services = yield* Effect.context<FileSystem.FileSystem | Path.Path | SecureRandom.SecureRandom>()
      const conversations = log.state(FactLedger.conversations).pipe(Effect.orDie)

      const claudeSessions = (agent: NodeName) =>
        log.state(FactLedger.startedSessions).pipe(
          Effect.orDie,
          Effect.map((started) => FactLedger.claudeSessionsOf(started, agent))
        )

      const agents = Effect.gen(function* () {
        const definition = yield* graph.definition
        const board = yield* states.board
        const opened = yield* conversations
        const now = yield* DateTime.now

        return agentsIn(definition).map(statusOf(board, opened, now))
      })

      const summaryOf = Effect.fnUntraced(function* (conversation: FactLedger.Conversation) {
        const claude = yield* claudeSessions(conversation.agent)
        const drafts = yield* ClaudeTranscript.history(options.home, claude)
        const asked = drafts.flatMap((draft) => (ClaudeTranscript.Draft.$is("UserTurn")(draft) ? [draft.text] : []))

        const summary: SessionSummary = {
          id: conversation.id,
          agent: conversation.agent,
          harness: "claude",
          machine: options.machine,
          startedAt: conversation.at,
          title: `${conversation.agent} in Claude`,
          prompt: asked[0] ?? "No messages yet",
          outcome: "",
          turns: asked.length
        }

        return summary
      })

      const sessions = Effect.fn("AgentSessions.sessions")(function* (agent: NodeName) {
        const definition = yield* graph.definition

        if (!agentsIn(definition).includes(agent)) {
          return yield* new AgentNotFound({ agent, message: `${agent} is not an agent in the graph.` })
        }

        const conversation = yield* FactLedger.openConversation(agent).pipe(
          Effect.provideService(FactLog, log),
          Effect.provideContext(services)
        )

        const summary = yield* summaryOf(conversation).pipe(Effect.provideContext(services))

        return [summary]
      })

      const inSession = <A>(session: SessionId, read: (agent: NodeName) => Stream.Stream<A>) =>
        Stream.unwrap(
          Effect.map(conversations, (opened) =>
            Option.match(owning(opened, session), {
              onNone: () => Stream.fail(new SessionNotFound({ session, message: "No agent session has this id." })),
              onSome: (conversation) => read(conversation.agent)
            })
          )
        )

      const transcript = (session: SessionId) =>
        inSession(session, (agent) =>
          Stream.merge(ClaudeTranscript.follow(options.home, claudeSessions(agent)), asks.entries(agent)).pipe(
            Stream.provideContext(services)
          )
        )

      const transcriptBatches = (session: SessionId) =>
        inSession(session, (agent) =>
          batches(
            Stream.zipLatestWith(
              ClaudeTranscript.soFar(options.home, claudeSessions(agent)),
              asks.soFar(agent),
              (told, asked): ReadonlyArray<ReadonlyArray<TranscriptEntry>> => [told, asked]
            )
          ).pipe(Stream.provideContext(services))
        )

      const ownerOf = (session: SessionId) =>
        Effect.flatMap(conversations, (opened) =>
          Effect.fromOption(owning(opened, session)).pipe(
            Effect.mapError(() => new SessionNotFound({ session, message: "No agent session has this id." }))
          )
        )

      const answer = Effect.fn("AgentSessions.answer")(function* (
        session: SessionId,
        question: EntryId,
        text: string,
        by: Actor
      ) {
        const conversation = yield* ownerOf(session)

        yield* asks
          .answer(conversation.agent, question, text)
          .pipe(
            Effect.provideService(Letters, lettersThrough(graph, by)),
            Effect.mapError(answerRefusal(session, question))
          )
      })

      const storeSecret = Effect.fn("AgentSessions.storeSecret")(function* (
        session: SessionId,
        request: EntryId,
        value: Redacted.Redacted,
        by: Actor
      ) {
        const conversation = yield* ownerOf(session)

        yield* asks
          .store(conversation.agent, request, value)
          .pipe(
            Effect.provideService(Letters, lettersThrough(graph, by)),
            Effect.catchTag("SecretNotStored", Effect.die),
            Effect.mapError(secretRefusal(session, request))
          )
      })

      return Sessions.of({
        agents,
        statuses: states.changes.pipe(
          Stream.mapEffect(() => agents),
          Stream.flatMap(Stream.fromIterable)
        ),
        sessions,
        transcript,
        transcriptBatches,
        answer,
        storeSecret
      })
    })
  )
