import { SqliteClient } from "@effect/sql-sqlite-bun"
import { BunFileSystem } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { MessageId } from "@storm/kernel/Ids.ts"
import { Effect, FileSystem, Layer } from "effect"
import { DeliveryTries } from "./TriesRepo.ts"

const message = MessageId.make("01a24b56-0000-7000-8000-000000000001")
const other = MessageId.make("01a24b56-0000-7000-8000-000000000002")

const onFile = (filename: string) => DeliveryTries.layer.pipe(Layer.provide(SqliteClient.layer({ filename })))

const triedOnce = DeliveryTries.use((tries) => tries.tried(message))

describe("DeliveryTries", () => {
  it.live("carries a message's count on from where it was when the store is opened again", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const filename = `${directory}/cluster.db`

      const before = yield* Effect.all([triedOnce, triedOnce]).pipe(Effect.provide(onFile(filename)))
      const after = yield* triedOnce.pipe(Effect.provide(onFile(filename)))

      assert.deepStrictEqual([...before, after], [1, 2, 3])
    }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer))
  )

  it.effect("starts a settled message's count again and keeps each message's count apart", () =>
    Effect.gen(function* () {
      const tries = yield* DeliveryTries
      yield* tries.tried(message)
      yield* tries.tried(other)
      yield* tries.settled(message)
      const again = yield* tries.tried(message)
      const second = yield* tries.tried(other)

      assert.deepStrictEqual([again, second], [1, 2])
    }).pipe(Effect.provide(onFile(":memory:")))
  )
})
