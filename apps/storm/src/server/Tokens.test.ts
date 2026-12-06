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

const tokenOf = (root: string, name: NodeName) =>
  Effect.map(Effect.service(Vault.Vault), (vault) => vault.read(name, Tokens.tokenName)).pipe(
    Effect.flatten,
    Effect.provide(Vault.files(root))
  )

const ownerToken = (root: string) => tokenOf(root, NodeName.make("shane"))

const leadToken = (root: string) => tokenOf(root, lead)

describe("agent tokens", () => {
  it.live(
    "each agent's token and the owner's are minted once into owner-only vault files and still name them after a restart",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const root = yield* fs.makeTempDirectoryScoped()
        const first = yield* Effect.service(Principals).pipe(Effect.provide(startedIn(root)))
        const minted = yield* leadToken(root)
        const firstOwnerToken = yield* ownerToken(root)
        const second = yield* Effect.service(Principals).pipe(Effect.provide(startedIn(root)))
        const kept = yield* leadToken(root)
        const named = yield* second.identify(minted)
        const unknown = yield* first.identify(Redacted.make("not-a-token"))
        const file = yield* fs.stat(`${root}/storm-lead/storm-token`)
        const ownerFile = yield* fs.stat(`${root}/shane/storm-token`)
        const asOwner = yield* second.identify(firstOwnerToken)

        assert.strictEqual(Redacted.value(kept), Redacted.value(minted))
        assert.deepStrictEqual(named, Option.some(nodeActor(lead)))
        assert.isTrue(Option.isNone(unknown))
        assert.deepStrictEqual(asOwner, Option.some(owner))
        assert.strictEqual(file.mode & 0o777, 0o600)
        assert.strictEqual(ownerFile.mode & 0o777, 0o600)
      }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )
})
