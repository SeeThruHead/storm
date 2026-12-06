import { SqliteMigrator } from "@effect/sql-sqlite-bun"
import type { MessageId } from "@storm/kernel/Ids.ts"
import { Context, Effect, HashMap, Layer, Option, Ref, Schema } from "effect"
import { SqlClient, SqlSchema } from "effect/sql"
import { loader, table } from "./migrations.ts"

const TriesRow = Schema.Struct({ tries: Schema.Int })

export class DeliveryTries extends Context.Service<
  DeliveryTries,
  {
    readonly tried: (id: MessageId) => Effect.Effect<number>
    readonly settled: (id: MessageId) => Effect.Effect<void>
    readonly forgiven: (id: MessageId) => Effect.Effect<void>
  }
>()("@storm/graph/DeliveryTries") {
  static readonly layer = Layer.effect(
    DeliveryTries,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient

      const counted = SqlSchema.findOne({
        Request: Schema.String,
        Result: TriesRow,
        execute: (id) => sql`insert into delivery_tries (message_id, tries) values (${id}, 1)
          on conflict (message_id) do update set tries = delivery_tries.tries + 1
          returning tries`
      })

      return DeliveryTries.of({
        tried: Effect.fn("DeliveryTries.tried")(function* (id: MessageId) {
          const row = yield* counted(id).pipe(Effect.orDie)

          return row.tries
        }),
        forgiven: Effect.fn("DeliveryTries.forgiven")(function* (id: MessageId) {
          yield* sql`update delivery_tries set tries = tries - 1 where message_id = ${id} and tries > 0`.pipe(
            Effect.orDie
          )
        }),
        settled: Effect.fn("DeliveryTries.settled")(function* (id: MessageId) {
          yield* sql`delete from delivery_tries where message_id = ${id}`.pipe(Effect.orDie)
        })
      })
    })
  ).pipe(Layer.provide(SqliteMigrator.layer({ loader, table })), Layer.orDie)

  static readonly memory = Layer.effect(
    DeliveryTries,
    Effect.gen(function* () {
      const counts = yield* Ref.make(HashMap.empty<MessageId, number>())

      return DeliveryTries.of({
        tried: (id) =>
          Ref.modify(counts, (all) => {
            const count = Option.getOrElse(HashMap.get(all, id), () => 0) + 1

            return [count, HashMap.set(all, id, count)] as const
          }),
        settled: (id) => Ref.update(counts, HashMap.remove(id)),
        forgiven: (id) =>
          Ref.update(counts, (all) =>
            Option.match(HashMap.get(all, id), {
              onNone: () => all,
              onSome: (count) => HashMap.set(all, id, Math.max(count - 1, 0))
            })
          )
      })
    })
  )
}
