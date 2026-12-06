import { Graph } from "@storm/graph/Graph.ts"
import type { Definition } from "@storm/graph/Definition.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import type { MachineName, SessionId } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { AgentNotFound, NoSuchQuestion, NoSuchRequest, SessionNotFound } from "@storm/sessions/Session.ts"
import type { SessionSummary, Status } from "@storm/sessions/Session.ts"
import { Sessions } from "@storm/sessions/Sessions.ts"
import * as ClaudeTranscript from "@storm/sessions/agent/ClaudeTranscript.ts"
import * as FactLedger from "@storm/sessions/agent/FactLedger.ts"
import { DateTime, Effect, FileSystem, Layer, Option, Path, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { AgentStates } from "./AgentStates.ts"
import type { Board } from "./AgentStates.ts"

export type Options = {
  readonly home: string
  readonly machine: MachineName
}

type Conversations = Readonly<Record<NodeName, FactLedger.Conversation>>

const agentsIn = (graph: Definition): ReadonlyArray<NodeName> =>
  Object.entries(graph.nodes).flatMap(([name, node]) => (node._tag === "Agent" ? [NodeName.make(name)] : []))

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

const owning = (conversations: Conversations, session: SessionId) =>
  Option.fromNullishOr(Object.values(conversations).find((conversation) => conversation.id === session))

export const layer = (options: Options) =>
  Layer.effect(
    Sessions,
    Effect.gen(function* () {
      const graph = yield* Graph
      const log = yield* FactLog
      const states = yield* AgentStates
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
        const asked = drafts.flatMap((draft) => (draft._tag === "UserTurn" ? [draft.text] : []))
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

      const transcript = (session: SessionId) =>
        Stream.unwrap(
          Effect.map(conversations, (opened) =>
            Option.match(owning(opened, session), {
              onNone: () => Stream.fail(new SessionNotFound({ session, message: "No agent session has this id." })),
              onSome: (conversation) =>
                ClaudeTranscript.follow(options.home, claudeSessions(conversation.agent)).pipe(
                  Stream.provideContext(services)
                )
            })
          )
        )

      return Sessions.of({
        agents,
        statuses: states.changes.pipe(
          Stream.mapEffect(() => agents),
          Stream.flatMap(Stream.fromIterable)
        ),
        sessions,
        transcript,
        answer: (session, question) =>
          Effect.fail(
            new NoSuchQuestion({ session, question, message: "Real agents do not ask questions through Storm yet." })
          ),
        storeSecret: (session, request) =>
          Effect.fail(
            new NoSuchRequest({ session, request, message: "Real agents do not ask for secrets through Storm yet." })
          )
      })
    })
  )
