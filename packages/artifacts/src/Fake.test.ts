import { assert, describe, it } from "@effect/vitest"
import { DocSlug, DocSpaceId, TicketKey } from "@storm/kernel/Ids.ts"
import { Duration, Effect, Layer } from "effect"
import { SecureRandom } from "effect/crypto"
import { TestClock } from "effect/testing"
import { Artifacts } from "./Artifacts.ts"
import { linkedTickets } from "./Doc.ts"
import * as Fake from "./Fake.ts"

const fake = Fake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto))

describe("the Artifacts fake", () => {
  it.effect("lists a doc space per slice with the store it syncs with", () =>
    Effect.gen(function* () {
      const spaces = yield* Artifacts.use((artifacts) => artifacts.spaces)

      assert.deepStrictEqual(
        spaces.map((space) => [space.slice, space.target]),
        [
          ["storm", "storm"],
          ["homelab", "obsidian"],
          ["media", "notion"],
          ["atlas", "notion"],
          ["beacon", "notion"]
        ]
      )
    }).pipe(Effect.provide(fake))
  )

  it.effect("lists a space's PRDs and docs, and opens one with the tickets it links", () =>
    Effect.gen(function* () {
      const artifacts = yield* Artifacts
      const spaces = yield* artifacts.spaces
      const atlas = spaces.find((space) => space.slice === "atlas")?.id ?? (yield* Effect.die("no atlas space"))
      const docs = yield* artifacts.docs(atlas)
      const checkout = yield* artifacts.doc(DocSlug.make("prd-checkout"))

      assert.deepStrictEqual(
        docs.map((doc): ReadonlyArray<string | undefined> => [doc.slug, doc.state, doc.owner._tag]),
        [
          ["prd-checkout", "approved", "Person"],
          ["prd-search", "draft", "Person"]
        ]
      )
      assert.deepStrictEqual(
        linkedTickets(checkout.blocks),
        ["AT-305", "AT-311", "AT-320", "AT-322"].map((key) => TicketKey.make(key))
      )
    }).pipe(Effect.provide(fake))
  )

  it.effect("saves edited blocks and stamps the doc with the time of the edit", () =>
    Effect.gen(function* () {
      const artifacts = yield* Artifacts
      yield* TestClock.adjust(Duration.minutes(5))
      const edited = yield* artifacts.edit(DocSlug.make("doc-ci"), [{ _tag: "Heading", text: "CI" }])
      const reopened = yield* artifacts.doc(DocSlug.make("doc-ci"))

      assert.deepStrictEqual(reopened, edited)
      assert.deepStrictEqual(reopened.blocks, [{ _tag: "Heading", text: "CI" }])
      assert.strictEqual(reopened.summary.updatedAt.epochMilliseconds, Duration.toMillis(Duration.minutes(5)))
    }).pipe(Effect.provide(fake))
  )

  it.effect("refuses an unknown doc and an unknown space", () =>
    Effect.gen(function* () {
      const artifacts = yield* Artifacts
      const noDoc = yield* Effect.flip(artifacts.doc(DocSlug.make("prd-nothing")))
      const noSpace = yield* Effect.flip(artifacts.docs(DocSpaceId.make("01890000-0000-7000-8000-000000000000")))

      assert.strictEqual(noDoc._tag, "DocNotFound")
      assert.strictEqual(noSpace._tag, "DocSpaceNotFound")
    }).pipe(Effect.provide(fake))
  )
})
