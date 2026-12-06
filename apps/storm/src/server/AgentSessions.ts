import { Graph } from "@storm/graph/Graph.ts"
import type { Definition } from "@storm/graph/Definition.ts"
import { NodeName, SessionId } from "@storm/kernel/Ids.ts"
import type { MachineName } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { AgentNotFound, SessionNotFound } from "@storm/sessions/Session.ts"
import type { SessionSummary, Status } from "@storm/sessions/Session.ts"
import { Sessions } from "@storm/sessions/Sessions.ts"
import * as ClaudeTranscript from "@storm/sessions/agent/ClaudeTranscript.ts"
import * as FactLedger from "@storm/sessions/agent/FactLedger.ts"
import { DateTime, Effect, FileSystem, Layer, Option, Order, Path, Stream } from "effect"
import { SecureRandom } from "effect/crypto"

export type Options = {
  readonly home: string
  readonly machine: MachineName
}

type Known = Readonly<Record<SessionId, FactLedger.Started>>

type Held = { readonly id: SessionId; readonly started: FactLedger.Started }

const agentsIn = (graph: Definition): ReadonlyArray<NodeName> =>
  Object.entries(graph.nodes).flatMap(([name, node]) => (node._tag === "Agent" ? [NodeName.make(name)] : []))

const newestFirst = Order.mapInput(Order.flip(DateTime.Order), (held: Held) => held.started.at)

const sessionsOf = (known: Known, agent: NodeName): ReadonlyArray<Held> =>
  Object.entries(known)
    .flatMap(([id, started]) => (started.agent === agent ? [{ id: SessionId.make(id), started }] : []))
    .toSorted(newestFirst)

const statusOf =
  (known: Known, now: DateTime.Utc) =>
  (agent: NodeName): Status =>
    Option.match(Option.fromNullishOr(sessionsOf(known, agent)[0]), {
      onNone: () => ({ agent, state: "asleep", note: "", since: now }),
      onSome: (latest) => ({ agent, state: "asleep", note: "", since: latest.started.at, session: latest.id })
    })

export const layer = (options: Options) =>
  Layer.effect(
    Sessions,
    Effect.gen(function* () {
      const graph = yield* Graph
      const log = yield* FactLog
      const services = yield* Effect.context<FileSystem.FileSystem | Path.Path | SecureRandom.SecureRandom>()
      const known = log.state(FactLedger.startedSessions).pipe(Effect.orDie)

      const agents = Effect.gen(function* () {
        const definition = yield* graph.definition
        const sessions = yield* known
        const now = yield* DateTime.now

        return agentsIn(definition).map(statusOf(sessions, now))
      })

      const summaryOf = Effect.fnUntraced(function* (held: Held) {
        const drafts = yield* ClaudeTranscript.history(options.home, held.started.claude)
        const asked = drafts.flatMap((draft) => (draft._tag === "UserTurn" ? [draft.text] : []))
        const summary: SessionSummary = {
          id: held.id,
          agent: held.started.agent,
          harness: "claude",
          machine: options.machine,
          startedAt: held.started.at,
          title: `${held.started.agent} in Claude`,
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
        const all = yield* known

        return yield* Effect.forEach(sessionsOf(all, agent), summaryOf).pipe(Effect.provideContext(services))
      })

      const transcript = (session: SessionId) =>
        Stream.unwrap(
          Effect.map(known, (all) =>
            Option.match(Option.fromNullishOr(all[session]), {
              onNone: () => Stream.fail(new SessionNotFound({ session, message: "No agent session has this id." })),
              onSome: (started) =>
                ClaudeTranscript.follow(options.home, started.claude).pipe(Stream.provideContext(services))
            })
          )
        )

      return Sessions.of({
        agents,
        statuses: Stream.unwrap(Effect.map(agents, Stream.fromIterable)),
        sessions,
        transcript
      })
    })
  )
