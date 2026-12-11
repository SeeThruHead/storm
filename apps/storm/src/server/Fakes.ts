import { Flow } from "@storm/graph/Flow.ts"
import { ActionKeys } from "@storm/framework/Once.ts"
import { BunServices } from "@effect/platform-bun"
import * as Artifacts from "@storm/artifacts/Fake.ts"
import * as Comms from "@storm/comms/Fake.ts"
import * as Graph from "@storm/graph/Fake.ts"
import { Graph as GraphService } from "@storm/graph/Graph.ts"
import type { MessageSent } from "@storm/graph/Flow.ts"
import * as Inbox from "@storm/inbox/Fake.ts"
import * as Vault from "@storm/identity/Vault.ts"

import * as PreferencesStore from "@storm/identity/PreferencesStore.ts"
import * as VaultMemory from "@storm/identity/VaultMemory.ts"
import type { Logins } from "@storm/identity/Logins.ts"
import type { Principals } from "@storm/framework/Identity.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import * as Sessions from "@storm/sessions/Fake.ts"
import { Sessions as SessionsService } from "@storm/sessions/Sessions.ts"
import type { Terminals } from "@storm/sessions/Terminals.ts"
import * as TerminalsFake from "@storm/sessions/TerminalsFake.ts"

import * as Work from "@storm/work/Fake.ts"
import { Effect, Layer, Predicate, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import * as Keeper from "./Keeper.ts"
import * as Tokens from "./Tokens.ts"
import * as SeededTimeline from "./SeededTimeline.ts"
import * as TerminalFacts from "./TerminalFacts.ts"

const facts = FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(":memory:")))

const timelineSeeded = (seeds: SeededTimeline.SeedCount) =>
  SeededTimeline.layer(SeededTimeline.home, seeds).pipe(Layer.provideMerge(Graph.layer))

const typedBy = (message: MessageSent): string =>
  Predicate.isTagged(message.sender, "Node") ? ` (typed by ${message.sender.node})` : ""

const letterOf = (message: MessageSent): string => `${message.from}${typedBy(message)}: ${message.text}`

const lettersHeard = Layer.effectDiscard(
  Effect.gen(function* () {
    const graph = yield* GraphService
    const letters = yield* Sessions.Letters

    const passed = (message: MessageSent) =>
      Effect.andThen(
        letters.heard(message.to, letterOf(message)),
        message.id === undefined ? Effect.void : letters.told(message.from, message.to, message.text, message.id)
      )

    yield* Effect.forkScoped(
      Stream.runForEach(graph.flow, (moment) => (Flow.isAnyOf(["MessageSent"])(moment) ? passed(moment) : Effect.void))
    )
  })
)

const sessionsHearing = Layer.effect(SessionsService, Effect.service(SessionsService)).pipe(
  Layer.provide(Layer.provideMerge(lettersHeard, Sessions.layer)),
  Layer.provide(Graph.layer)
)

const withTerminals = <E, R, PE, PR>(
  terminals: Layer.Layer<Terminals, E, R>,
  principals: Layer.Layer<Principals | Logins, PE, PR>,
  seeds: SeededTimeline.SeedCount = SeededTimeline.noSeeds
) =>
  principals.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        timelineSeeded(seeds),
        Comms.layer,
        Work.layer,
        Artifacts.layer,
        Inbox.layer,
        PreferencesStore.memory,
        ActionKeys.memory,
        sessionsHearing,
        TerminalFacts.over(terminals)
      ).pipe(Layer.provide(facts))
    )
  )

export const layer = withTerminals(TerminalsFake.layer, Tokens.layer.pipe(Layer.provide(VaultMemory.memory))).pipe(
  Layer.provide(SecureRandom.layerWebCrypto)
)

export const withKeeper = (settings: Keeper.Settings, seeds: SeededTimeline.SeedCount = SeededTimeline.noSeeds) =>
  withTerminals(
    Keeper.layer(settings),
    Tokens.layer.pipe(Layer.provide(Vault.files(`${settings.data}/secrets`))),
    seeds
  ).pipe(Layer.provide(BunServices.layer), Layer.provide(SecureRandom.layerWebCrypto))
