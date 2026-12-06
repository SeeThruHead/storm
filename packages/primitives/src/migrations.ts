import { Effect } from "effect"
import { Migrator, SqlClient } from "effect/sql"

const facts = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`create table facts (
    seq integer primary key autoincrement,
    id text not null unique,
    at text not null,
    kind text not null,
    data text not null
  )`
  yield* sql`create table cursors (reader text primary key, seq integer not null)`
  yield* sql`create table projections (name text primary key, seq integer not null, state text not null)`
})

export const loader = Migrator.fromRecord({ "0001_facts": facts })
