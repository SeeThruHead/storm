import { assert, describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { ActorId, generateId } from "./Ids.ts"

const Uuid4 = Schema.String.check(Schema.isUUID(4))

describe("branded ids", () => {
  it.prop("every id survives encode then decode unchanged", { id: ActorId }, ({ id }) => {
    assert.strictEqual(Schema.decodeSync(ActorId)(Schema.encodeSync(ActorId)(id)), id)
  })

  it.prop("a UUID of another version is refused", { uuid: Uuid4 }, ({ uuid }) => {
    assert.isFalse(Schema.is(ActorId)(uuid))
  })

  it.effect("generated ids decode as the branded id and sort in the order they were made", () =>
    Effect.gen(function* () {
      const ids = yield* Effect.replicateEffect(generateId(ActorId), 5)

      assert.isTrue(ids.every(Schema.is(ActorId)))
      assert.deepStrictEqual(ids.toSorted(), ids)
    }).pipe(Effect.provide(SecureRandom.layerWebCrypto))
  )
})
