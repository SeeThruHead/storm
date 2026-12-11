import { FactId, generateId } from "@storm/kernel/Ids.ts"
import { FactKind } from "@storm/primitives/Fact.ts"
import type { NewFact } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { DateTime, Effect, Layer, Option, Predicate, Schema } from "effect"
import { Entity, Message, MessageStorage, SqlMessageStorage } from "effect/cluster"
import { PersistenceError } from "effect/cluster/ClusterError"
import type { Reply } from "effect/cluster"
import type { Rpc } from "effect/rpc"
import { SecureRandom } from "effect/crypto"

export const envelopeKind = FactKind.make("envelope")

export const Address = Schema.Struct({ entityType: Schema.String, entityId: Schema.String })

export type Address = typeof Address.Type

export const EnvelopeSaved = Schema.TaggedStruct("EnvelopeSaved", {
  envelope: Schema.Json,
  from: Schema.optionalKey(Address)
})

export const EnvelopeAnswered = Schema.TaggedStruct("EnvelopeAnswered", {
  requestId: Schema.String,
  reply: Schema.Literals(["Success", "Failure", "Chunk"])
})

export const EnvelopeFact = Schema.Union([EnvelopeSaved, EnvelopeAnswered]).pipe(Schema.toTaggedUnion("_tag"))

export type EnvelopeFact = typeof EnvelopeFact.Type

const encodeFact = Schema.encodeEffect(Schema.toCodecJson(EnvelopeFact))

const replyOf = <R extends Rpc.Any>(reply: Reply.Reply<R>): typeof EnvelopeAnswered.Type =>
  EnvelopeAnswered.make({
    requestId: String(reply.requestId),
    reply: Predicate.isTagged(reply, "Chunk") ? "Chunk" : reply.exit._tag
  })

const sender = Effect.map(Effect.serviceOption(Entity.CurrentAddress), (address) =>
  Option.match(address, {
    onNone: () => ({}),
    onSome: (found) => ({ from: { entityType: found.entityType, entityId: found.entityId } })
  })
)

export const layer = Layer.effect(
  MessageStorage.MessageStorage,
  Effect.gen(function* () {
    const inner = yield* MessageStorage.MessageStorage
    const log = yield* FactLog
    const random = yield* SecureRandom.SecureRandom

    const record = Effect.fn("LoggedMessageStorage.record")(function* (fact: EnvelopeFact) {
      const data = yield* encodeFact(fact).pipe(Effect.orDie)
      const id = yield* generateId(FactId).pipe(Effect.provideService(SecureRandom.SecureRandom, random))
      const at = yield* DateTime.now
      const entry: NewFact = { id, at, kind: envelopeKind, data }
      yield* Effect.annotateCurrentSpan({ "storm.fact": id, "storm.envelope": fact._tag })
      yield* log.append([entry]).pipe(Effect.mapError((cause) => new PersistenceError({ cause })))
    })

    const saved = Effect.fnUntraced(function* <R extends Rpc.Any>(message: Message.Outgoing<R>) {
      const encoded = yield* Message.serializeEnvelope(message)
      const envelope = yield* Schema.decodeUnknownEffect(Schema.Json)(encoded).pipe(Effect.orDie)
      const from = yield* sender
      yield* record(EnvelopeSaved.make({ envelope, ...from }))
    })

    return MessageStorage.MessageStorage.of({
      ...inner,
      saveRequest: (message) => Effect.andThen(saved(message), inner.saveRequest(message)),
      saveEnvelope: (message) => Effect.andThen(saved(message), inner.saveEnvelope(message)),
      saveReply: (reply) => Effect.andThen(record(replyOf(reply.reply)), inner.saveReply(reply))
    })
  })
).pipe(Layer.provide(SqlMessageStorage.layer))
