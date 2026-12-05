import { Effect, Schema } from "effect"
import { SecureRandom } from "effect/crypto"

export const Uuid7 = Schema.String.check(Schema.isUUID(7))

export const ActorId = Uuid7.pipe(Schema.brand("ActorId"))
export type ActorId = typeof ActorId.Type

export const generateId = Effect.fn("Ids.generateId")(function* <A>(id: Schema.Codec<A, string>) {
  const random = yield* SecureRandom.SecureRandom
  const uuid = yield* random.uuidV7()

  return yield* Schema.decodeEffect(id)(uuid).pipe(Effect.orDie)
})
