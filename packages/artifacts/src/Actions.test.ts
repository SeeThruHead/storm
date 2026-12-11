import { assert, layer } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { DocSlug } from "@storm/kernel/Ids.ts"
import { Effect, Layer } from "effect"
import { SecureRandom } from "effect/crypto"
import { ArtifactsActions } from "./Actions.ts"
import * as Fake from "./Fake.ts"
import { handlers } from "./Handlers.ts"

const served = serve(
  ArtifactsActions,
  handlers.pipe(Layer.provide(Fake.layer), Layer.provide(SecureRandom.layerWebCrypto))
)

layer(served)("Artifacts over HTTP", (it) => {
  it.effect("answers every action from the fake", () =>
    Effect.gen(function* () {
      const artifacts = yield* client(ArtifactsActions)
      const spaces = yield* artifacts.ListDocSpaces()
      const space = spaces[0]?.id ?? (yield* Effect.die("no spaces"))
      const docs = yield* artifacts.ListDocs({ space })
      const doc = yield* artifacts.GetDoc({ doc: DocSlug.make("prd-primitives") })

      const edited = yield* artifacts.EditDoc({
        doc: DocSlug.make("prd-primitives"),
        blocks: [...doc.blocks, { _tag: "Paragraph", text: "Five retries." }]
      })

      assert.strictEqual(spaces.length, 5)
      assert.strictEqual(docs.length, 5)
      assert.strictEqual(edited.blocks.length, doc.blocks.length + 1)
    })
  )

  it.effect("carries DocNotFound across the wire", () =>
    Effect.gen(function* () {
      const artifacts = yield* client(ArtifactsActions)
      const error = yield* Effect.flip(artifacts.GetDoc({ doc: DocSlug.make("prd-nothing") }))

      assert.strictEqual(error._tag, "DocNotFound")
    })
  )
})
