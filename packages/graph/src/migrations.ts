import { Effect } from "effect"
import { Migrator, SqlClient } from "effect/sql"

const deliveryTries = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`create table delivery_tries (message_id text primary key, tries integer not null)`
})

export const loader = Migrator.fromRecord({ "0001_delivery_tries": deliveryTries })

export const table = "graph_migrations"
