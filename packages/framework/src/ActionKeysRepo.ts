import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-bun"
import { Actor } from "@storm/kernel/Actor.ts"
import { ActionKey, MarkId } from "@storm/kernel/Ids.ts"
import { Context, DateTime, Effect, HashMap, Layer, type Option, Ref, Schema } from "effect"
import { Migrator, SqlClient, SqlSchema } from "effect/sql"

export const StepKey = Schema.String.check(Schema.isPattern(/^[0-9a-f-]{36}\/.+$/)).pipe(Schema.brand("StepKey"))

export type StepKey = typeof StepKey.Type

export const stepOf = (key: ActionKey, step: string): StepKey => StepKey.make(`${key}/${step}`)

export const OnceKey = Schema.Union([ActionKey, MarkId, StepKey])

export type OnceKey = typeof OnceKey.Type

export const Kept = Schema.Struct({
  action: Schema.NonEmptyString,
  caller: Schema.NullOr(Actor),
  result: Schema.String,
  at: Schema.DateTimeUtc
})

export type Kept = typeof Kept.Type

const KeptRow = Schema.Struct({
  action: Schema.NonEmptyString,
  caller: Schema.fromJsonString(Schema.toCodecJson(Schema.NullOr(Actor))),
  result: Schema.String,
  at: Schema.DateTimeUtcFromString
})

const actionKeys = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`create table action_keys (
    key text primary key,
    action text not null,
    caller text not null,
    result text not null,
    at text not null
  )`
  yield* sql`create index action_keys_at on action_keys (at)`
})

const loader = Migrator.fromRecord({ "0001_action_keys": actionKeys })

const table = "action_keys_migrations"

const isBefore = (cutoff: DateTime.Utc) => (kept: Kept) => DateTime.isLessThan(kept.at, cutoff)

export class ActionKeysRepo extends Context.Service<
  ActionKeysRepo,
  {
    readonly find: (key: OnceKey) => Effect.Effect<Option.Option<Kept>>
    readonly keep: (key: OnceKey, kept: Kept) => Effect.Effect<void>
    readonly forgetBefore: (cutoff: DateTime.Utc) => Effect.Effect<void>
  }
>()("@storm/framework/ActionKeysRepo") {
  static readonly layer = Layer.effect(
    ActionKeysRepo,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient

      const found = SqlSchema.findOneOption({
        Request: OnceKey,
        Result: KeptRow,
        execute: (key) => sql`select action, caller, result, at from action_keys where key = ${key}`
      })

      const kept = SqlSchema.void({
        Request: Schema.Struct({ key: OnceKey, ...KeptRow.fields }),
        execute: (row) => sql`insert into action_keys ${sql.insert(row)} on conflict (key) do nothing`
      })

      return ActionKeysRepo.of({
        find: (key) => found(key).pipe(Effect.orDie),
        keep: (key, entry) => kept({ key, ...entry }).pipe(Effect.orDie),
        forgetBefore: (cutoff) =>
          sql`delete from action_keys where at < ${DateTime.formatIso(cutoff)}`.pipe(Effect.asVoid, Effect.orDie)
      })
    })
  )

  static readonly sqlite = (filename: string) =>
    ActionKeysRepo.layer.pipe(
      Layer.provide(SqliteMigrator.layer({ loader, table })),
      Layer.provide(SqliteClient.layer({ filename })),
      Layer.orDie
    )

  static readonly memory = Layer.effect(
    ActionKeysRepo,
    Effect.map(Ref.make(HashMap.empty<OnceKey, Kept>()), (all) =>
      ActionKeysRepo.of({
        find: (key) => Effect.map(Ref.get(all), HashMap.get(key)),
        keep: (key, entry) => Ref.update(all, (now) => (HashMap.has(now, key) ? now : HashMap.set(now, key, entry))),
        forgetBefore: (cutoff) =>
          Ref.update(
            all,
            HashMap.filter((entry) => !isBefore(cutoff)(entry))
          )
      })
    )
  )
}
