import { BunServices } from "@effect/platform-bun"
import * as Artifacts from "@storm/artifacts/Fake.ts"
import * as Comms from "@storm/comms/Fake.ts"
import * as Graph from "@storm/graph/Fake.ts"
import * as Inbox from "@storm/inbox/Fake.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import * as Sessions from "@storm/sessions/Fake.ts"
import type { Terminals } from "@storm/sessions/Terminals.ts"
import * as TerminalsFake from "@storm/sessions/TerminalsFake.ts"
import * as Timeline from "@storm/timeline/Fake.ts"
import * as Work from "@storm/work/Fake.ts"
import { Layer } from "effect"
import { SecureRandom } from "effect/crypto"
import * as Keeper from "./Keeper.ts"
import * as LogTimeline from "./LogTimeline.ts"
import * as TerminalFacts from "./TerminalFacts.ts"

const facts = FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(":memory:")))

const timeline = LogTimeline.over(Timeline.layer, NodeName.make("shane")).pipe(
  Layer.provide(LogTimeline.fromLogAndGraph),
  Layer.provideMerge(Graph.layer)
)

const withTerminals = <E, R>(terminals: Layer.Layer<Terminals, E, R>) =>
  Layer.mergeAll(
    timeline,
    Comms.layer,
    Work.layer,
    Artifacts.layer,
    Inbox.layer,
    Sessions.layer,
    TerminalFacts.over(terminals)
  ).pipe(Layer.provide(facts))

export const layer = withTerminals(TerminalsFake.layer).pipe(Layer.provide(SecureRandom.layerWebCrypto))

export const withKeeper = (settings: Keeper.Settings) =>
  withTerminals(Keeper.layer(settings)).pipe(
    Layer.provide(BunServices.layer),
    Layer.provide(SecureRandom.layerWebCrypto)
  )
