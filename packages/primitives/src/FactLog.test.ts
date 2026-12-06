import { BunFileSystem } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { FactId } from "@storm/kernel/Ids.ts"
import { DateTime, Effect, FileSystem, Layer, Schema, Stream, Fiber } from "effect"
import { FactKind, ReaderName, Seq } from "./Fact.ts"
import type { NewFact, StoredFact } from "./Fact.ts"
import { FactLog, register } from "./FactLog.ts"
import { FactLogRepo } from "./FactLogRepo.ts"
import * as Projection from "./Projection.ts"

const Counts = Schema.Record(Schema.String, Schema.Int)

const countByKind = Projection.make({
  name: Projection.ProjectionName.make("count-by-kind"),
  state: Counts,
  initial: {},
  step: (counts: typeof Counts.Type, fact: StoredFact) => ({ ...counts, [fact.kind]: (counts[fact.kind] ?? 0) + 1 })
})

const logAt = (filename: string) =>
  FactLog.layer([register(countByKind)]).pipe(Layer.provide(FactLogRepo.sqlite(filename)))

const Generated = Schema.Struct({
  id: FactId,
  kind: Schema.Literals(["ticket.moved", "post.sent", "node.up"]),
  minute: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 })),
  n: Schema.Int
})

const factOf = (generated: typeof Generated.Type): NewFact => ({
  id: generated.id,
  at: DateTime.makeUnsafe(generated.minute * 60_000),
  kind: FactKind.make(generated.kind),
  data: { n: generated.n }
})

const Batches = Schema.Array(Schema.Array(Generated))

const ids = (facts: ReadonlyArray<{ readonly id: string }>) => facts.map((fact) => fact.id)

const reader = ReaderName.make("timeline")

describe("FactLog", () => {
  it.effect.prop(
    "a projection kept up on every append equals replaying every stored fact",
    { batches: Batches },
    ({ batches }) =>
      Effect.gen(function* () {
        const log = yield* FactLog
        yield* Effect.forEach(batches, (batch) => log.append(batch.map(factOf)))
        const stored = yield* log.after(Seq.make(0), Number.MAX_SAFE_INTEGER)
        const kept = yield* log.state(countByKind)

        assert.deepStrictEqual(kept, Projection.replay(countByKind, stored))
      }).pipe(Effect.provide(logAt(":memory:")))
  )

  it.effect.prop(
    "stores each fact id once, in the order first appended, whatever is repeated",
    { batches: Batches },
    ({ batches }) =>
      Effect.gen(function* () {
        const log = yield* FactLog
        const facts = batches.flat().map(factOf)
        yield* log.append(facts)
        const again = yield* log.append(facts)
        const stored = yield* log.after(Seq.make(0), Number.MAX_SAFE_INTEGER)

        assert.deepStrictEqual(ids(stored), [...new Set(ids(facts))])
        assert.deepStrictEqual(again, [])
        assert.isTrue(stored.every((fact, index) => index === 0 || (stored[index - 1]?.seq ?? 0) < fact.seq))
      }).pipe(Effect.provide(logAt(":memory:")))
  )

  it.effect.prop("a reader's cursor only moves forward", { moves: Schema.Array(Seq) }, ({ moves }) =>
    Effect.gen(function* () {
      const log = yield* FactLog
      yield* Effect.forEach(moves, (seq) => log.advance(reader, seq))
      const cursor = yield* log.cursor(reader)

      assert.strictEqual(cursor, Math.max(0, ...moves))
    }).pipe(Effect.provide(logAt(":memory:")))
  )

  it.effect("keeps facts, cursors and projections across a restart, and the reader resumes where it was", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const filename = `${directory}/facts.db`
      const facts = [
        { id: FactId.make("01890000-0000-7000-8000-000000000001"), kind: "ticket.moved", minute: 1, n: 1 },
        { id: FactId.make("01890000-0000-7000-8000-000000000002"), kind: "post.sent", minute: 2, n: 2 },
        { id: FactId.make("01890000-0000-7000-8000-000000000003"), kind: "ticket.moved", minute: 3, n: 3 }
      ] as const
      const first = yield* Effect.gen(function* () {
        const log = yield* FactLog
        const stored = yield* log.append(facts.map(factOf))
        yield* log.advance(reader, stored[1]?.seq ?? Seq.make(0))

        return stored
      }).pipe(Effect.provide(logAt(filename)))

      const resumed = yield* Effect.gen(function* () {
        const log = yield* FactLog
        const cursor = yield* log.cursor(reader)
        const rest = yield* log.after(cursor, 10)
        const counts = yield* log.state(countByKind)

        return { cursor, rest, counts }
      }).pipe(Effect.provide(logAt(filename)))

      assert.strictEqual(resumed.cursor, first[1]?.seq)
      assert.deepStrictEqual(ids(resumed.rest), [facts[2].id])
      assert.deepStrictEqual(resumed.counts, { "ticket.moved": 2, "post.sent": 1 })
    }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer))
  )

  it.effect("tells watchers about facts once they are stored, and not repeats", () =>
    Effect.gen(function* () {
      const log = yield* FactLog
      const fact = factOf({ id: FactId.make("01890000-0000-7000-8000-000000000009"), kind: "node.up", minute: 5, n: 0 })
      const watching = yield* log.appended.pipe(Stream.take(1), Stream.runCollect, Effect.forkChild)
      yield* Effect.yieldNow
      yield* log.append([fact])
      yield* log.append([fact])
      const seen = yield* Fiber.join(watching)

      assert.deepStrictEqual(ids(Array.from(seen)), [fact.id])
    }).pipe(Effect.provide(logAt(":memory:")))
  )
})
