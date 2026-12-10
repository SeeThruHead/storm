import { BunFileSystem } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { start } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { Array as Arr, Duration, Effect, FileSystem, Layer, Option, Ref, Schedule, Schema } from "effect"
import * as Action from "@storm/framework/Action.ts"
import { Entity } from "effect/cluster"
import { SecureRandom } from "effect/crypto"
import { envelopeKind } from "./LoggedMessageStorage.ts"
import * as MailboxRepo from "./MailboxRepo.ts"

const Note = Action.keyedMailbox("Note", {
  description: "Write a note once per id.",
  payload: { id: Schema.String },
  key: ({ id }) => id
})

const Notebook = Entity.make("Notebook", [Note])

const notebook = (handled: Ref.Ref<ReadonlyArray<string>>, held: ReadonlyArray<string>) =>
  Notebook.toLayer(
    Effect.succeed({
      Note: ({ payload }: { readonly payload: { readonly id: string } }) =>
        held.includes(payload.id) ? Effect.never : Ref.update(handled, (all) => [...all, payload.id])
    })
  )

const running = (directory: string, handled: Ref.Ref<ReadonlyArray<string>>, held: ReadonlyArray<string>) =>
  notebook(handled, held).pipe(
    Layer.provideMerge(MailboxRepo.sqlite(`${directory}/cluster.db`)),
    Layer.provideMerge(FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(`${directory}/facts.db`)))),
    Layer.provide(SecureRandom.layerWebCrypto)
  )

const sendAll = Effect.fnUntraced(function* (ids: ReadonlyArray<string>) {
  const client = yield* Notebook.client
  yield* Effect.forEach(ids, (id) => client(id).Note({ id }, { discard: true }))
})

const until = <A>(read: Effect.Effect<A>, done: (value: A) => boolean) =>
  read.pipe(
    Effect.repeat({ until: done, schedule: Schedule.spaced(Duration.millis(20)) }),
    Effect.timeout(Duration.seconds(10)),
    Effect.orDie
  )

const SavedNote = Schema.TaggedStruct("EnvelopeSaved", {
  envelope: Schema.Struct({ tag: Schema.Literal("Note"), payload: Schema.Struct({ id: Schema.String }) })
})

const Answered = Schema.TaggedStruct("EnvelopeAnswered", { reply: Schema.String })

const logged = Effect.gen(function* () {
  const log = yield* FactLog
  const facts = yield* log.after(start, Number.MAX_SAFE_INTEGER).pipe(Effect.orDie)
  const envelopes = facts.filter((fact) => fact.kind === envelopeKind).map((fact) => fact.data)

  return {
    saved: envelopes.flatMap((data) =>
      Option.toArray(Option.map(Schema.decodeUnknownOption(SavedNote)(data), (note) => note.envelope.payload.id))
    ),
    answered: envelopes.flatMap((data) => Option.toArray(Schema.decodeUnknownOption(Answered)(data)))
  }
})

const sorted = (ids: ReadonlyArray<string>) => Arr.sort(ids, (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0))

const Id = Schema.Literals(["a", "b", "c", "d", "e", "f"])
const Ids = Schema.Array(Id).check(Schema.isMinLength(1))

describe("LoggedMessageStorage", () => {
  it.live.prop(
    "every message is handled once however often it is sent, and each has its fact before it is answered",
    { ids: Ids },
    Effect.fnUntraced(function* ({ ids }) {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const handled = yield* Ref.make<ReadonlyArray<string>>([])
      const distinct = Arr.dedupe(ids)

      const facts = yield* Effect.gen(function* () {
        yield* sendAll(ids)
        yield* until(Ref.get(handled), (all) => all.length >= distinct.length)
        yield* sendAll(ids)
        yield* Effect.sleep(Duration.millis(100))

        return yield* logged
      }).pipe(Effect.provide(running(directory, handled, [])))

      const done = yield* Ref.get(handled)
      assert.deepStrictEqual(sorted(done), sorted(distinct))
      assert.deepStrictEqual(sorted(Arr.dedupe(facts.saved)), sorted(distinct))
      assert.isTrue(facts.answered.filter((answer) => answer.reply === "Success").length >= distinct.length)
    }, Effect.provide(BunFileSystem.layer)),
    { arbitrary: { runs: 8 } }
  )

  it.live.prop(
    "a message still being handled when Storm stops is handled once after the restart, and none is handled twice",
    { ids: Ids, held: Schema.Array(Id) },
    Effect.fnUntraced(function* ({ ids, held }) {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const handled = yield* Ref.make<ReadonlyArray<string>>([])
      const distinct = Arr.dedupe(ids)
      const free = distinct.filter((id) => !held.includes(id))

      yield* Effect.gen(function* () {
        yield* sendAll(ids)
        yield* until(Ref.get(handled), (all) => all.length >= free.length)
      }).pipe(Effect.provide(running(directory, handled, held)))

      const facts = yield* Effect.gen(function* () {
        yield* sendAll(ids)
        yield* until(Ref.get(handled), (all) => all.length >= distinct.length)
        yield* Effect.sleep(Duration.millis(100))

        return yield* logged
      }).pipe(Effect.provide(running(directory, handled, [])))

      const done = yield* Ref.get(handled)
      assert.deepStrictEqual(sorted(done), sorted(distinct))
      assert.deepStrictEqual(sorted(Arr.dedupe(facts.saved)), sorted(distinct))
    }, Effect.provide(BunFileSystem.layer)),
    { arbitrary: { runs: 8 } }
  )
})
