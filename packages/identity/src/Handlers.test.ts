import { assert, layer } from "@effect/vitest"
import { knownBy } from "@storm/framework/Identity.ts"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { NodeActor } from "@storm/kernel/Actor.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Option, Redacted, Stream } from "effect"
import { IdentityActions } from "./Actions.ts"
import { handlers } from "./Handlers.ts"
import { memory } from "./PreferencesStore.ts"
import { layer as loginsFor } from "./Logins.ts"
import * as VaultMemory from "./VaultMemory.ts"
import { SecureRandom } from "effect/crypto"

const shane = NodeName.make("shane")

const lead = NodeName.make("storm-lead")

const asLead = { headers: { authorization: "Bearer lead-token" } }

const asOwner = { headers: { authorization: "Bearer owner-token" } }

const principals = knownBy([
  { token: Redacted.make("owner-token"), actor: owner },
  { token: Redacted.make("lead-token"), actor: NodeActor.make({ node: lead }) }
])

const logins = loginsFor({ owner: Option.none(), agents: [] }).pipe(
  Layer.provide(VaultMemory.memory),
  Layer.provide(SecureRandom.layerWebCrypto)
)

const firstOf = <A, E, R>(stream: Stream.Stream<A, E, R>) => Stream.runHead(stream)

layer(serve(IdentityActions, handlers.pipe(Layer.provide([memory, logins])), principals))(
  "whose settings",
  (served) => {
    served.effect("each caller sets and sees only their own settings", () =>
      Effect.gen(function* () {
        const api = yield* client(IdentityActions, Option.none())

        yield* api.SetPreferences({ preferences: { theme: "light" } }, asOwner)
        yield* api.SetPreferences({ preferences: { theme: "dark", motion: "reduce" } }, asLead)
        const mine = yield* firstOf(api.WatchPreferences({}, asOwner))
        const leads = yield* firstOf(api.WatchPreferences({}, asLead))

        assert.deepStrictEqual(mine, Option.some({ theme: "light" }))
        assert.deepStrictEqual(leads, Option.some({ theme: "dark", motion: "reduce" }))
      })
    )

    served.effect("one caller cannot set or read another's settings, even by naming them", () =>
      Effect.gen(function* () {
        const api = yield* client(IdentityActions, Option.none())

        yield* api.SetPreferences({ person: shane, preferences: { theme: "light", performance: true } }, asOwner)

        const refused = yield* api
          .SetPreferences({ person: shane, preferences: { theme: "dark" } }, asLead)
          .pipe(Effect.flip)

        const peeked = yield* firstOf(api.WatchPreferences({ person: shane }, asLead))
        const still = yield* firstOf(api.WatchPreferences({ person: shane }, asOwner))

        assert.strictEqual(refused._tag, "PreferencesRefused")
        assert.deepStrictEqual(peeked, Option.some({}))
        assert.deepStrictEqual(still, Option.some({ theme: "light", performance: true }))
      })
    )

    served.effect("each caller learns who Storm takes it to be from its own token", () =>
      Effect.gen(function* () {
        const api = yield* client(IdentityActions, Option.none())

        const ownerIs = yield* api.WhoAmI(undefined, asOwner)
        const leadIs = yield* api.WhoAmI(undefined, asLead)

        assert.deepStrictEqual(ownerIs, owner)
        assert.deepStrictEqual(leadIs, NodeActor.make({ node: lead }))
      })
    )
  }
)
