import * as Artifacts from "@storm/artifacts/Fake.ts"
import * as Comms from "@storm/comms/Fake.ts"
import * as Graph from "@storm/graph/Fake.ts"
import * as Inbox from "@storm/inbox/Fake.ts"
import * as Sessions from "@storm/sessions/Fake.ts"
import * as Terminals from "@storm/sessions/TerminalsFake.ts"
import * as Timeline from "@storm/timeline/Fake.ts"
import * as Work from "@storm/work/Fake.ts"
import { Layer } from "effect"
import { SecureRandom } from "effect/crypto"

export const layer = Layer.mergeAll(
  Graph.layer,
  Comms.layer,
  Work.layer,
  Artifacts.layer,
  Timeline.layer,
  Inbox.layer,
  Sessions.layer,
  Terminals.layer
).pipe(Layer.provide(SecureRandom.layerWebCrypto))
