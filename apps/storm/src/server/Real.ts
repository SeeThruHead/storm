import { ActionKeys } from "@storm/framework/Once.ts"
import { BunServices } from "@effect/platform-bun"
import * as Artifacts from "@storm/artifacts/Fake.ts"
import * as Comms from "@storm/comms/Fake.ts"
import { mapping, processes } from "@storm/graph/Defaults.ts"
import { Definition } from "@storm/graph/Definition.ts"
import * as MailboxRepo from "@storm/graph/MailboxRepo.ts"
import { NodeKinds } from "@storm/graph/NodeKind.ts"
import * as Structure from "@storm/graph/Structure.ts"
import * as Taxonomy from "@storm/graph/Taxonomy.ts"
import * as Runtime from "@storm/graph/Runtime.ts"

import { MachineName, NodeName } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import * as AgentSdk from "@storm/sessions/agent/AgentSdk.ts"
import * as Asks from "@storm/sessions/agent/Asks.ts"
import type { ClaudeCode } from "@storm/sessions/agent/ClaudeCode.ts"
import * as FactLedger from "@storm/sessions/agent/FactLedger.ts"
import { Agent } from "@storm/sessions/agent/Agent.ts"
import { Human } from "@storm/sessions/agent/Human.ts"
import * as LetterAnswers from "./LetterAnswers.ts"
import * as Work from "@storm/work/Fake.ts"
import { Effect, FileSystem, Layer, Option, Path, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import * as AgentKind from "./AgentKind.ts"
import * as Secrets from "./Secrets.ts"
import * as Tokens from "./Tokens.ts"
import * as Vault from "@storm/identity/Vault.ts"
import * as AgentStates from "./AgentStates.ts"
import * as AgentSessions from "./AgentSessions.ts"
import * as Keeper from "./Keeper.ts"
import * as LogInbox from "./LogInbox.ts"
import * as PreferencesStore from "@storm/identity/PreferencesStore.ts"
import * as LogTimeline from "./LogTimeline.ts"
import * as TerminalFacts from "./TerminalFacts.ts"

export type Settings = Keeper.Settings & {
  readonly graph: string
  readonly machine: string
  readonly agents: Option.Option<AgentSdk.Settings>
}

const owner = NodeName.make("shane")

const graphFrom = Effect.fn("Real.graphFrom")(function* (file: string) {
  const fs = yield* FileSystem.FileSystem
  const text = yield* fs.readFileString(file)

  const graph = yield* Schema.decodeEffect(Schema.fromJsonString(Definition))(text)
  const sound = yield* Structure.checked(graph)

  return yield* Taxonomy.checked(sound)
})

export const agentKinds = (claude: Option.Option<Layer.Layer<ClaudeCode>>) =>
  Option.match(claude, {
    onNone: () => NodeKinds.layer({ Agent: AgentKind.held }),
    onSome: (harness) =>
      Layer.unwrap(Effect.map(AgentKind.make, (agent) => NodeKinds.layer({ Agent: agent }))).pipe(
        Layer.provide(Agent.claudeCode),
        Layer.provide(Layer.mergeAll(harness, FactLedger.layer, Human.asks))
      )
  })

const live = Effect.fn("Real.live")(function* (settings: Settings, claude: Option.Option<Layer.Layer<ClaudeCode>>) {
  const path = yield* Path.Path
  const graph = yield* graphFrom(settings.graph)
  yield* Effect.flatMap(FileSystem.FileSystem, (fs) => fs.makeDirectory(settings.data, { recursive: true }))

  const facts = FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(path.join(settings.data, "facts.db"))))
  const cluster = MailboxRepo.sqlite(path.join(settings.data, "cluster.db")).pipe(Layer.provide(facts))
  const keeper = TerminalFacts.over(Keeper.layer(settings)).pipe(Layer.provide(facts))
  const asks = Asks.layer.pipe(Layer.provide([Secrets.layer(path.join(settings.data, "secrets")), facts]))

  const nodes = Runtime.layer({ graph, owner, mapping, processes }).pipe(
    Layer.provide(agentKinds(claude)),
    Layer.provide(cluster),
    Layer.provideMerge(facts),
    Layer.provideMerge(keeper),
    Layer.provideMerge(AgentStates.layer),
    Layer.provideMerge(asks)
  )

  const machine = yield* Schema.decodeEffect(MachineName)(settings.machine)
  const sessions = AgentSessions.layer({ home: settings.home, machine }).pipe(Layer.provide(nodes))
  const timeline = LogTimeline.layer(owner).pipe(Layer.provideMerge(nodes))

  const inbox = LogInbox.layer.pipe(Layer.provide(nodes))

  const tokens = Tokens.layer.pipe(
    Layer.provide(Vault.files(path.join(settings.data, "secrets"))),
    Layer.provide(nodes)
  )

  const preferences = PreferencesStore.facts.pipe(Layer.provide(nodes))

  const answers = LetterAnswers.layer.pipe(Layer.provide(nodes))

  const keys = ActionKeys.sqlite(path.join(settings.data, "keys.db"))

  return Layer.mergeAll(
    timeline,
    sessions,
    inbox,
    tokens,
    preferences,
    answers,
    keys,
    Comms.layer,
    Work.layer,
    Artifacts.layer
  )
})

const composed = (settings: Settings, claude: Option.Option<Layer.Layer<ClaudeCode>>) =>
  Layer.unwrap(live(settings, claude)).pipe(
    Layer.provide(BunServices.layer),
    Layer.provide(SecureRandom.layerWebCrypto)
  )

export const layer = (settings: Settings) => composed(settings, Option.map(settings.agents, AgentSdk.layer))

export const recorded = (settings: Settings, claude: Layer.Layer<ClaudeCode>) => composed(settings, Option.some(claude))
