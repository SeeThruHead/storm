import { Node } from "@storm/graph/Definition.ts"
import { EventKind } from "@storm/graph/Events.ts"
import { NotRecorded } from "@storm/sessions/agent/Records.ts"
import type { Recorder } from "@storm/sessions/agent/Records.ts"
import * as Performance from "@storm/framework/Performance.ts"
import type { EdgeKind } from "@storm/graph/Definition.ts"
import type { Behaviour, Message, NoOutlet, NodeContext, Outlet, Undelivered } from "@storm/graph/NodeKind.ts"
import type { FactUnrecorded } from "@storm/primitives/FactLog.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import * as AgentSession from "@storm/sessions/agent/AgentSession.ts"
import { OutletName, OutletRefused } from "@storm/sessions/agent/AgentTools.ts"
import type { Outlet as AgentOutlet } from "@storm/sessions/agent/AgentTools.ts"
import { Agent } from "@storm/sessions/agent/Agent.ts"
import { Asks } from "@storm/sessions/agent/Asks.ts"
import type { Session } from "@storm/sessions/agent/Agent.ts"
import { DateTime, Effect, Option, Predicate, Ref, Schema, Stream } from "effect"
import { AgentStates, reading, waiting } from "./AgentStates.ts"

export type Needs = Agent

const verbs: Record<EdgeKind, string> = {
  talks: "tell",
  spawns: "spawn",
  takes: "hand",
  opens: "type_into",
  wakes: "wake",
  reports: "report_to"
}

const purposes: Record<EdgeKind, (to: NodeName) => string> = {
  talks: (to) => `Send a message to ${to}. They can answer you.`,
  spawns: (to) => `Ask ${to} to start a piece of work.`,
  takes: (to) => `Hand work to ${to}.`,
  opens: (to) => `Send text to ${to}.`,
  wakes: (to) => `Wake ${to} with a message.`,
  reports: (to) => `Report to ${to}.`
}

const snake = (name: string) => name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "_")

const toolNameOf = (outlet: Outlet) =>
  outlet.kind === "Queue" ? `enqueue_${snake(outlet.to)}` : `${verbs[outlet.along]}_${snake(outlet.to)}`

const purposeOf = (outlet: Outlet) =>
  outlet.kind === "Queue" ? `Put work on the ${outlet.to} queue.` : purposes[outlet.along](outlet.to)

export const agentOutlet = (outlet: Outlet): AgentOutlet => {
  const name = OutletName.make(toolNameOf(outlet))

  return {
    name,
    description: purposeOf(outlet),
    send: (text) =>
      outlet.send(text).pipe(
        Effect.mapBoth({
          onSuccess: (message) => message.id,
          onFailure: (error) =>
            new OutletRefused({
              outlet: name,
              reason: refusalOf(error)
            })
        })
      )
  }
}

const refusalOf = (error: NoOutlet | Undelivered | FactUnrecorded): string => {
  if (Predicate.isTagged(error, "NoOutlet")) return `there is no longer an edge to ${error.to}`

  if (Predicate.isTagged(error, "FactUnrecorded")) return error.message

  return error.reason
}

const briefOf = (name: NodeName, node: Option.Option<Node>) =>
  node.pipe(
    Option.filter((found) => Node.isAnyOf(["Agent"])(found)),
    Option.flatMap((agent) => Option.fromNullishOr(agent.brief)),
    Option.getOrElse(() => `You are ${name}, an agent in Storm.`)
  )

const workdirOf = (node: Option.Option<Node>) =>
  Option.match(
    Option.flatMap(
      Option.filter(node, (found) => Node.isAnyOf(["Agent"])(found)),
      (agent) => Option.fromNullishOr(agent.workdir)
    ),
    { onNone: () => ({}), onSome: (workdir) => ({ workdir }) }
  )

const typist = (message: Message): { readonly by?: NodeName } =>
  Predicate.isTagged(message.sender, "Node") ? { by: message.sender.node } : {}

const kindOf = Schema.decodeUnknownEffect(EventKind)

const notAKind = (kind: string) =>
  new NotRecorded({ message: `"${kind}" is not a kind of event the graph can declare.` })

const recorderFor =
  (context: NodeContext): Recorder =>
  (made) =>
    kindOf(made.kind).pipe(
      Effect.mapError(() => notAKind(made.kind)),
      Effect.flatMap((kind) =>
        context
          .record({ ...made, kind })
          .pipe(Effect.mapError((refused) => new NotRecorded({ message: refused.message })))
      ),
      Effect.asVoid,
      Effect.withSpan("AgentKind.record", { attributes: { "storm.node": context.name, "storm.kind": made.kind } })
    )

const letterOf = (message: Message): AgentSession.Letter => ({
  id: AgentSession.LetterId.make(message.id),
  from: message.from,
  text: message.text,
  ...typist(message)
})

export const make = Effect.gen(function* () {
  const open = yield* Ref.make<ReadonlyMap<NodeName, Session>>(new Map())
  const states = yield* AgentStates
  const agents = yield* Agent
  const asks = yield* Asks

  const forget = (name: NodeName) => Ref.update(open, (all) => new Map([...all].filter(([held]) => held !== name)))

  const up = Effect.fnUntraced(function* (context: NodeContext) {
    const node = yield* context.node

    const agent = yield* agents.start({
      name: context.name,
      brief: briefOf(context.name, node),
      ...workdirOf(node),
      outlets: context.outlets.pipe(Effect.map((outlets) => outlets.map(agentOutlet))),
      outletChanges: context.outletChanges.pipe(Stream.map((outlets) => outlets.map(agentOutlet))),
      record: recorderFor(context)
    })

    const upAt = yield* DateTime.now
    yield* agent.transcript.pipe(
      Stream.filter((entry) => DateTime.isGreaterThanOrEqualTo(entry.at, upAt)),
      Stream.runForEach(() => context.progressed),
      Effect.forkScoped
    )
    yield* Ref.update(open, (all) => new Map([...all, [context.name, agent]]))
    yield* states.set(context.name, "asleep", waiting)
    yield* Effect.addFinalizer(() => forget(context.name))
  })

  const receive = Effect.fnUntraced(function* (context: NodeContext, message: Message) {
    if (yield* asks.answeredBy(context.name, message.id)) return
    const all = yield* Ref.get(open)
    const agent = yield* Effect.fromNullishOr(all.get(context.name)).pipe(Effect.orDie)

    yield* states.set(context.name, "working", reading(message.from))
    yield* agent
      .take(letterOf(message))
      .pipe(
        Performance.timed("turn", context.name),
        Effect.withSpan("AgentKind.turn", { attributes: { "storm.node": context.name, "storm.message": message.id } }),
        Effect.orDie,
        Effect.ensuring(states.set(context.name, "asleep", waiting))
      )
  })

  const behaviour: Behaviour<Needs> = { up, receive }

  return behaviour
})

export const held: Behaviour = { receive: () => Effect.never }
