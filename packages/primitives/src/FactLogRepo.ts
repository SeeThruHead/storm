import { FactId } from "@storm/kernel/Ids.ts"
import { Array as Arr, Context, Effect, Layer, Option, Schema } from "effect"
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-bun"
import { SqlClient, SqlError, SqlSchema } from "effect/sql"
import { FactKind, Seq, StoredFact } from "./Fact.ts"
import type { NewFact, ReaderName } from "./Fact.ts"
import { loader } from "./migrations.ts"
import type { ProjectionName } from "./Projection.ts"

export class FactStoreError extends Schema.TaggedError<FactStoreError, { readonly brand: unique symbol }>()(
  "FactStoreError",
  { operation: Schema.String, message: Schema.String }
) {}

const FactRow = Schema.Struct({
  id: FactId,
  at: Schema.DateTimeUtcFromString,
  kind: FactKind,
  data: Schema.fromJsonString(Schema.Json)
})

const StoredRow = Schema.Struct({ ...FactRow.fields, seq: Seq })

const SavedRow = Schema.Struct({ seq: Seq, state: Schema.fromJsonString(Schema.Json) })

export type Saved = typeof SavedRow.Type

const CursorRow = Schema.Struct({ seq: Seq })

const failed =
  (operation: string) =>
  (error: { readonly message: string }): FactStoreError =>
    new FactStoreError({ operation, message: error.message })

const toStored = (row: typeof StoredRow.Type): StoredFact => StoredFact.make(row)

export class FactLogRepo extends Context.Service<
  FactLogRepo,
  {
    readonly insert: (facts: ReadonlyArray<NewFact>) => Effect.Effect<ReadonlyArray<StoredFact>, FactStoreError>
    readonly after: (seq: Seq, limit: number) => Effect.Effect<ReadonlyArray<StoredFact>, FactStoreError>
    readonly before: (seq: Seq, limit: number) => Effect.Effect<ReadonlyArray<StoredFact>, FactStoreError>
    readonly at: (seqs: ReadonlyArray<Seq>) => Effect.Effect<ReadonlyArray<StoredFact>, FactStoreError>
    readonly cursor: (reader: ReaderName) => Effect.Effect<Option.Option<Seq>, FactStoreError>
    readonly advance: (reader: ReaderName, seq: Seq) => Effect.Effect<void, FactStoreError>
    readonly saved: (name: ProjectionName) => Effect.Effect<Option.Option<Saved>, FactStoreError>
    readonly save: (name: ProjectionName, saved: Saved) => Effect.Effect<void, FactStoreError>
    readonly transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E | FactStoreError, R>
  }
>()("@storm/primitives/FactLogRepo") {
  static readonly layer = Layer.effect(
    FactLogRepo,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient

      const encodeFacts = Schema.encodeEffect(Schema.Array(FactRow))
      const encodeSaved = Schema.encodeEffect(SavedRow)

      const after = SqlSchema.findAll({
        Request: Schema.Struct({ seq: Seq, limit: Schema.Int }),
        Result: StoredRow,
        execute: ({ seq, limit }) => sql`select * from facts where seq > ${seq} order by seq limit ${limit}`
      })

      const before = SqlSchema.findAll({
        Request: Schema.Struct({ seq: Seq, limit: Schema.Int }),
        Result: StoredRow,
        execute: ({ seq, limit }) => sql`select * from facts where seq < ${seq} order by seq desc limit ${limit}`
      })

      const at = SqlSchema.findAll({
        Request: Schema.Array(Seq),
        Result: StoredRow,
        execute: (seqs) => sql`select * from facts where ${sql.in("seq", seqs)} order by seq desc`
      })

      const cursor = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: CursorRow,
        execute: (reader) => sql`select seq from cursors where reader = ${reader}`
      })

      const saved = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: SavedRow,
        execute: (name) => sql`select seq, state from projections where name = ${name}`
      })

      return FactLogRepo.of({
        insert: Effect.fn("FactLogRepo.insert")(
          function* (facts: ReadonlyArray<NewFact>) {
            const rows = yield* encodeFacts(facts)

            if (!Arr.isReadonlyArrayNonEmpty(rows)) return []
            const inserted = yield* sql`insert or ignore into facts ${sql.insert(rows)} returning *`
            const decoded = yield* Schema.decodeUnknownEffect(Schema.Array(StoredRow))(inserted)

            return decoded.map(toStored)
          },
          Effect.mapError(failed("insert"))
        ),
        before: Effect.fn("FactLogRepo.before")(
          function* (seq: Seq, limit: number) {
            const rows = yield* before({ seq, limit })

            return rows.map(toStored)
          },
          Effect.mapError(failed("before"))
        ),
        at: Effect.fn("FactLogRepo.at")(
          function* (seqs: ReadonlyArray<Seq>) {
            if (seqs.length === 0) return []
            const rows = yield* at(seqs)

            return rows.map(toStored)
          },
          Effect.mapError(failed("at"))
        ),
        after: Effect.fn("FactLogRepo.after")(
          function* (seq: Seq, limit: number) {
            const rows = yield* after({ seq, limit })

            return rows.map(toStored)
          },
          Effect.mapError(failed("after"))
        ),
        cursor: Effect.fn("FactLogRepo.cursor")(
          function* (reader: ReaderName) {
            const row = yield* cursor(reader)

            return Option.map(row, ({ seq }) => seq)
          },
          Effect.mapError(failed("cursor"))
        ),
        advance: Effect.fn("FactLogRepo.advance")(
          function* (reader: ReaderName, seq: Seq) {
            yield* sql`insert into cursors (reader, seq) values (${reader}, ${seq})
            on conflict (reader) do update set seq = max(cursors.seq, excluded.seq)`
          },
          Effect.mapError(failed("advance"))
        ),
        saved: Effect.fn("FactLogRepo.saved")(
          function* (name: ProjectionName) {
            return yield* saved(name)
          },
          Effect.mapError(failed("saved"))
        ),
        save: Effect.fn("FactLogRepo.save")(
          function* (name: ProjectionName, state: Saved) {
            const row = yield* encodeSaved(state)
            yield* sql`insert into projections (name, seq, state) values (${name}, ${row.seq}, ${row.state})
            on conflict (name) do update set seq = excluded.seq, state = excluded.state where excluded.seq > projections.seq`
          },
          Effect.mapError(failed("save"))
        ),
        transaction: (effect) =>
          sql
            .withTransaction(effect)
            .pipe(Effect.catchIf(SqlError.isSqlError, (error) => Effect.fail(failed("transaction")(error))))
      })
    })
  )

  static readonly sqlite = (filename: string) =>
    FactLogRepo.layer.pipe(
      Layer.provide(SqliteMigrator.layer({ loader })),
      Layer.provide(SqliteClient.layer({ filename })),
      Layer.orDie
    )
}
