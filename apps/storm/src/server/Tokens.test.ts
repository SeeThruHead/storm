import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { Principals } from "@storm/framework/Identity.ts"
import * as Graph from "@storm/graph/Fake.ts"
import * as Vault from "@storm/identity/Vault.ts"
import { nodeActor } from "@storm/kernel/Actor.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, FileSystem, Layer, Option, Redacted } from "effect"
import { SecureRandom } from "effect/crypto"
import * as Tokens from "./Tokens.ts"

const lead = NodeName.make("storm-lead")

const startedIn = (root: string) =>
  Tokens.layer.pipe(Layer.provide([Vault.files(root), Graph.layer]), Layer.provide(SecureRandom.layerWebCrypto))

const leadToken = (root: string) =>
  Effect.map(Effect.service(Vault.Vault), (vault) => vault.read(lead, Tokens.tokenName)).pipe(
    Effect.flatten,
    Effect.provide(Vault.files(root))
  )

describe("agent tokens", () => {
  it.live(
    "each agent's token is minted once into its own owner-only vault file and still names it after a restart",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const root = yield* fs.makeTempDirectoryScoped()
        const first = yield* Effect.service(Principals).pipe(Effect.provide(startedIn(root)))
        const minted = yield* leadToken(root)
        const second = yield* Effect.service(Principals).pipe(Effect.provide(startedIn(root)))
        const kept = yield* leadToken(root)
        const named = yield* second.identify(minted)
        const unknown = yield* first.identify(Redacted.make("not-a-token"))
        const file = yield* fs.stat(`${root}/storm-lead/storm-token`)

        assert.strictEqual(Redacted.value(kept), Redacted.value(minted))
        assert.deepStrictEqual(named, Option.some(nodeActor(lead)))
        assert.isTrue(Option.isNone(unknown))
        assert.deepStrictEqual(second.anonymous, owner)
        assert.strictEqual(file.mode & 0o777, 0o600)
      }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )
})
