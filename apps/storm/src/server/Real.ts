import { BunServices } from "@effect/platform-bun"
import * as Artifacts from "@storm/artifacts/Fake.ts"
import * as Comms from "@storm/comms/Fake.ts"
import { mapping, processes } from "@storm/graph/Defaults.ts"
import { Definition } from "@storm/graph/Definition.ts"
import * as MailboxRepo from "@storm/graph/MailboxRepo.ts"
import { NodeKinds } from "@storm/graph/NodeKind.ts"
import * as Runtime from "@storm/graph/Runtime.ts"
import * as Inbox from "@storm/inbox/Fake.ts"
import { MachineName, NodeName } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import * as AgentSdk from "@storm/sessions/agent/AgentSdk.ts"
import * as FactLedger from "@storm/sessions/agent/FactLedger.ts"
import * as Work from "@storm/work/Fake.ts"
import { Effect, FileSystem, Layer, Option, Path, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import * as AgentKind from "./AgentKind.ts"
import * as AgentStates from "./AgentStates.ts"
import * as AgentSessions from "./AgentSessions.ts"
import * as Keeper from "./Keeper.ts"
import * as LogTimeline from "./LogTimeline.ts"
import * as TerminalFacts from "./TerminalFacts.ts"

export type Settings = {
  readonly data: string
  readonly graph: string
  readonly home: string
  readonly shell: string
  readonly path: string
  readonly machine: string
  readonly agents: Option.Option<AgentSdk.Settings>
}

const owner = NodeName.make("shane")

const graphFrom = Effect.fn("Real.graphFrom")(function* (file: string) {
  const fs = yield* FileSystem.FileSystem
  const text = yield* fs.readFileString(file)

  return yield* Schema.decodeEffect(Schema.fromJsonString(Definition))(text)
})

export const agentKinds = (agents: Option.Option<AgentSdk.Settings>) =>
  Option.match(agents, {
    onNone: () => NodeKinds.layer({ Agent: AgentKind.held }),
    onSome: (sdk) =>
      Layer.unwrap(Effect.map(AgentKind.make, (agent) => NodeKinds.layer({ Agent: agent }))).pipe(
        Layer.provide(Layer.mergeAll(AgentSdk.layer(sdk), FactLedger.layer))
      )
  })

const live = Effect.fn("Real.live")(function* (settings: Settings) {
  const path = yield* Path.Path
  const graph = yield* graphFrom(settings.graph)
  yield* Effect.flatMap(FileSystem.FileSystem, (fs) => fs.makeDirectory(settings.data, { recursive: true }))

  const facts = FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(path.join(settings.data, "facts.db"))))
  const cluster = MailboxRepo.sqlite(path.join(settings.data, "cluster.db"))
  const keeper = TerminalFacts.over(Keeper.layer(settings)).pipe(Layer.provide(facts))
  const nodes = Runtime.layer({ graph, owner, mapping, processes }).pipe(
    Layer.provide(agentKinds(settings.agents)),
    Layer.provide(cluster),
    Layer.provideMerge(facts),
    Layer.provideMerge(keeper),
    Layer.provideMerge(AgentStates.layer)
  )

  const machine = yield* Schema.decodeEffect(MachineName)(settings.machine)
  const sessions = AgentSessions.layer({ home: settings.home, machine }).pipe(Layer.provide(nodes))
  const timeline = LogTimeline.over(LogTimeline.nothingElse, owner).pipe(
    Layer.provide(LogTimeline.fromLog),
    Layer.provideMerge(nodes)
  )

  return Layer.mergeAll(timeline, sessions, Comms.layer, Work.layer, Artifacts.layer, Inbox.layer)
})

export const layer = (settings: Settings) =>
  Layer.unwrap(live(settings)).pipe(Layer.provide(BunServices.layer), Layer.provide(SecureRandom.layerWebCrypto))
