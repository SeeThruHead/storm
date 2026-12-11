import { CurrentActor } from "@storm/framework/Identity.ts"
import * as Once from "@storm/framework/Once.ts"
import { ActionKeys } from "@storm/framework/Once.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { ActionKey, NodeName } from "@storm/kernel/Ids.ts"
import { start } from "@storm/primitives/Fact.ts"
import type { NewFact } from "@storm/primitives/Fact.ts"
import { FactLog, FirstWriteRetry } from "@storm/primitives/FactLog.ts"
import { withOutage } from "@storm/primitives/FactLog.testing.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { EffectHostScheduler } from "@anomaly/tear/host/effect"
import { type Context, Duration, Effect, Exit, Layer, ManagedRuntime, Option, Ref, Schema, Scope } from "effect"
import { SecureRandom } from "effect/crypto"
import { SendFromWindow } from "../Actions.ts"
import { Definition, Level, Node, Processes, Role } from "../Definition.ts"
import type { Mapping } from "../Definition.ts"
import { Edit } from "../Edit.ts"
import { Flow, isFlow } from "../Flow.ts"
import { Graph } from "../Graph.ts"
import * as MailboxRepo from "../MailboxRepo.ts"
import { NodeKinds, room } from "../NodeKind.ts"
import type { Behaviour, Message } from "../NodeKind.ts"
import * as Runtime from "../Runtime.ts"
import { edgesOnce } from "../WindowEdges.ts"

export type Received = ReadonlyArray<{ readonly to: string; readonly text: string }>

export const window = NodeName.make("storm-window")

export const firstAgent = NodeName.make("storm-pm")

export const secondAgent = NodeName.make("helper")

const processes = Schema.decodeSync(Processes)({
  fallback: "pm-preset",
  known: { "pm-preset": { name: "pm-preset", display: "PM", roles: ["PM"], chat: "PM", board: [], who: "Who" } }
})

const mapping: Mapping = { name: "none", rules: [] }

const preset = Schema.decodeSync(Definition)({
  nodes: {
    shane: Node.cases.Human.make({ display: "Shane" }),
    storm: Node.cases.Group.make({ display: "Storm", level: Level.make("slice"), boundary: "home" })
  },
  edges: []
})

const recording = (seen: Ref.Ref<Received>): Behaviour => ({
  receive: (_, message: Message) => Ref.update(seen, (all) => [...all, { to: message.to, text: message.text }])
})

const behaviours = (seen: Ref.Ref<Received>) =>
  NodeKinds.layer({
    Human: recording(seen),
    Group: recording(seen),
    Agent: recording(seen),
    Pool: recording(seen),
    Queue: recording(seen),
    Machine: recording(seen),
    Schedule: recording(seen),
    Terminal: recording(seen),
    Window: recording(seen),
    Channel: {
      receive: (context, message) =>
        Effect.andThen(room.receive(context, message), recording(seen).receive(context, message))
    }
  })

const facts = FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(":memory:")))

const storm = (seen: Ref.Ref<Received>) =>
  Layer.mergeAll(
    Runtime.layer({ graph: preset, owner: NodeName.make("shane"), mapping, processes }).pipe(
      Layer.provide(behaviours(seen)),
      Layer.provideMerge(MailboxRepo.memory),
      Layer.provideMerge(withOutage.pipe(Layer.provide(facts))),
      Layer.provide(SecureRandom.layerWebCrypto),
      Layer.provideMerge(Layer.succeed(FirstWriteRetry, { times: 2, first: Duration.millis(1) }))
    ),
    ActionKeys.memory
  )

type StormServices = Layer.Success<ReturnType<typeof storm>>

export type StormApp = {
  readonly runtime: ManagedRuntime.ManagedRuntime<StormServices, unknown>
  readonly seen: Ref.Ref<Received>
}

const connectSecondAgent = Effect.gen(function* () {
  const graph = yield* Graph
  const helper = Node.cases.Agent.make({ role: Role.make("worker") })
  yield* graph.apply(Edit.cases.AddNode.make({ name: secondAgent, node: helper }), owner)
  yield* graph.apply(Edit.cases.Connect.make({ edge: { kind: "talks", from: window, to: secondAgent } }), owner)
})

export const openStormWithTwoAgents = async (): Promise<StormApp> => {
  const seen = Ref.makeUnsafe<Received>([])
  const runtime = ManagedRuntime.make(storm(seen))
  await runtime.runPromise(connectSecondAgent)

  return { runtime, seen }
}

const sentOnce = Once.keyed(SendFromWindow)

export const keyNumbered = (n: number) => `0190a000-0000-7000-8000-${String(n).padStart(12, "0")}`

const actionKey = Schema.decodeSync(ActionKey)

export const sendFromWindow = (request: { readonly text: string; readonly key: string }) =>
  sentOnce(
    { window, text: request.text, key: actionKey(request.key) },
    Effect.flatMap(Effect.service(Graph), (graph) =>
      graph.sendFromWindow(window, request.text, owner, edgesOnce(actionKey(request.key)))
    )
  ).pipe(
    Effect.provideService(CurrentActor, owner),
    Effect.match({ onSuccess: () => "sent", onFailure: (error) => error._tag })
  )

export const settled = Effect.sleep(Duration.millis(60))

const MessageSentTo = Schema.TaggedStruct("MessageSent", { to: Schema.String })

const isSentTo = (to: string) => (fact: NewFact) => Schema.is(MessageSentTo)(fact.data) && fact.data.to === to

const flowOf = Schema.decodeUnknownOption(Schema.toCodecJson(Flow))

const textSentTo = (to: string) => (flow: Flow) =>
  Flow.isAnyOf(["MessageSent"])(flow) && flow.to === to ? [flow.text] : []

export const sentFacts = Effect.fnUntraced(function* (to: string) {
  const log = yield* FactLog
  const all = yield* log.after(start, Number.MAX_SAFE_INTEGER).pipe(Effect.orDie)

  return all
    .filter(isFlow)
    .flatMap((fact) => Option.toArray(flowOf(fact.data)))
    .flatMap(textSentTo(to))
})

export const sentTo = (to: string) => (written: ReadonlyArray<NewFact>) => written.some(isSentTo(to))

export type ScheduledStorm = {
  readonly scheduler: EffectHostScheduler
  readonly context: Context.Context<StormServices>
  readonly scope: Scope.Closeable
  readonly seen: Ref.Ref<Received>
}

export const openScheduledStorm = async (): Promise<ScheduledStorm> => {
  const seen = Ref.makeUnsafe<Received>([])
  const scheduler = new EffectHostScheduler({ maxOpsBeforeYield: 16, settleHorizonMs: 0 })
  const scope = await scheduler.run(Scope.make())
  const context = await scheduler.run(Layer.buildWithScope(storm(seen), scope).pipe(Effect.orDie))

  return { scheduler, context, scope, seen }
}

export const runIn = <A, E>(app: ScheduledStorm, effect: Effect.Effect<A, E, StormServices>) =>
  app.scheduler.run(Effect.provide(effect, app.context))

export const closeScheduledStorm = (app: ScheduledStorm) => app.scheduler.run(Scope.close(app.scope, Exit.void))

export const readIn = <A, E>(app: ScheduledStorm, effect: Effect.Effect<A, E, StormServices>) =>
  Effect.runSync(Effect.provide(effect, app.context))
