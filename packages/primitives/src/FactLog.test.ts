import { BunFileSystem } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { FactId } from "@storm/kernel/Ids.ts"
import { DateTime, Deferred, Effect, FileSystem, Layer, Option, Ref, Schema, Stream, Fiber } from "effect"
import { TestClock } from "effect/testing"
import { FactKind, ReaderName, Seq } from "./Fact.ts"
import type { NewFact, StoredFact } from "./Fact.ts"
import { FactLog, appendSurely, pageSize, register } from "./FactLog.ts"
import { Outage, forever, withOutage } from "./FactLog.testing.ts"
import type { FactLogUnavailable } from "./FactLog.ts"
import { FactLogRepo, FactStoreError } from "./FactLogRepo.ts"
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

const seenSeqs = Projection.make({
  name: Projection.ProjectionName.make("seen-seqs"),
  state: Schema.Array(Schema.Int),
  initial: [],
  step: (seen: ReadonlyArray<number>, fact: StoredFact): ReadonlyArray<number> => [...seen, fact.seq]
})

type Reads = { readonly limits: ReadonlyArray<number>; readonly saves: number }

const watchedRepo = (filename: string, reads: Ref.Ref<Reads>, failOnRead: number) =>
  Layer.effect(
    FactLogRepo,
    Effect.map(FactLogRepo.use(Effect.succeed), (repo) =>
      FactLogRepo.of({
        ...repo,
        after: (seq, limit) =>
          Ref.updateAndGet(reads, (was) => ({ ...was, limits: [...was.limits, limit] })).pipe(
            Effect.flatMap((now) =>
              now.limits.length === failOnRead
                ? Effect.fail(new FactStoreError({ operation: "after", message: "cut off" }))
                : repo.after(seq, limit)
            )
          ),
        save: (name, saved) =>
          Ref.update(reads, (was) => ({ ...was, saves: was.saves + 1 })).pipe(Effect.andThen(repo.save(name, saved)))
      })
    )
  ).pipe(Layer.provide(FactLogRepo.sqlite(filename)))

const behindLog = (filename: string, reads: Ref.Ref<Reads>, failOnRead = 0) =>
  FactLog.layer([]).pipe(Layer.provide(watchedRepo(filename, reads, failOnRead)))

const manyFacts = (count: number): ReadonlyArray<NewFact> =>
  Array.from({ length: count }, (_, index) =>
    factOf({
      id: FactId.make(`01890000-0000-7000-8000-${index.toString(16).padStart(12, "0")}`),
      kind: "post.sent",
      minute: index,
      n: index
    })
  )

const nothingRead: Reads = { limits: [], saves: 0 }

describe("FactLog catch-up in pages", () => {
  it.effect.prop(
    "pages of any size, read one after another, hold every fact once in order and none is larger than its size",
    { batches: Batches, size: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 7 })) },
    ({ batches, size }) =>
      Effect.gen(function* () {
        const log = yield* FactLog
        yield* log.append(batches.flat().map(factOf))
        const whole = yield* log.after(Seq.make(0), Number.MAX_SAFE_INTEGER)

        const pages = yield* Stream.runCollect(log.pages(Seq.make(0), size)).pipe(
          Effect.map((chunk) => Array.from(chunk))
        )

        assert.deepStrictEqual(ids(pages.flat()), ids(whole))
        assert.isTrue(pages.every((page) => page.length > 0 && page.length <= size))
      }).pipe(Effect.provide(logAt(":memory:")))
  )

  it.effect(
    "a projection far behind catches up a page at a time, saving after each, to the same state as reading it all",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        const filename = `${directory}/facts.db`
        const reads = yield* Ref.make(nothingRead)
        const count = pageSize * 2 + pageSize / 2

        const caughtUp = yield* Effect.gen(function* () {
          const log = yield* FactLog
          yield* log.append(manyFacts(count))
          yield* Ref.set(reads, nothingRead)
          const state = yield* log.state(seenSeqs)
          const whole = yield* log.after(Seq.make(0), Number.MAX_SAFE_INTEGER)

          return { state, whole }
        }).pipe(Effect.provide(behindLog(filename, reads)))

        const read = yield* Ref.get(reads)

        assert.deepStrictEqual(caughtUp.state, Projection.replay(seenSeqs, caughtUp.whole))
        assert.strictEqual(caughtUp.state.length, count)
        assert.isTrue(read.limits.slice(0, -1).every((limit) => limit <= pageSize))
        assert.strictEqual(read.saves, 3)
      }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer))
  )

  it.effect("a catch-up cut off part-way resumes from its last saved page, skipping and repeating nothing", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const filename = `${directory}/facts.db`
      const reads = yield* Ref.make(nothingRead)
      const count = pageSize * 3
      yield* FactLog.use((log) => log.append(manyFacts(count))).pipe(Effect.provide(behindLog(filename, reads)))
      yield* Ref.set(reads, nothingRead)

      const cut = yield* FactLog.use((log) => Effect.flip(log.state(seenSeqs))).pipe(
        Effect.provide(behindLog(filename, reads, 3))
      )

      const savedBeforeTheCut = (yield* Ref.get(reads)).saves
      yield* Ref.set(reads, nothingRead)
      const resumed = yield* FactLog.use((log) => log.state(seenSeqs)).pipe(Effect.provide(behindLog(filename, reads)))
      const resumedReads = yield* Ref.get(reads)

      const whole = yield* FactLog.use((log) => log.after(Seq.make(0), Number.MAX_SAFE_INTEGER)).pipe(
        Effect.provide(behindLog(filename, reads))
      )

      assert.strictEqual(cut._tag, "FactLogUnavailable")
      assert.strictEqual(savedBeforeTheCut, 2)
      assert.strictEqual(resumedReads.saves, 1)
      assert.deepStrictEqual(resumed, Projection.replay(seenSeqs, whole))
    }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer))
  )
})

const stalledRepo = (
  filename: string,
  reading: Deferred.Deferred<void>,
  latch: Deferred.Deferred<void>,
  positions: Ref.Ref<ReadonlyArray<number>>
) =>
  Layer.effect(
    FactLogRepo,
    Effect.map(FactLogRepo.use(Effect.succeed), (repo) =>
      FactLogRepo.of({
        ...repo,
        after: (seq, limit) => Deferred.succeed(reading, undefined).pipe(Effect.andThen(repo.after(seq, limit))),
        save: (name, saved) =>
          Deferred.await(latch).pipe(
            Effect.andThen(repo.save(name, saved)),
            Effect.andThen(repo.saved(name)),
            Effect.flatMap((stored) =>
              Ref.update(positions, (was) => [...was, ...Option.toArray(Option.map(stored, ({ seq }) => seq))])
            )
          )
      })
    )
  ).pipe(Layer.provide(FactLogRepo.sqlite(filename)))

describe("FactLog saved positions", () => {
  it.effect("a slow catch-up racing a fast one never moves the saved position back", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const filename = `${directory}/facts.db`
      const reads = yield* Ref.make(nothingRead)
      const reading = yield* Deferred.make<void>()
      const latch = yield* Deferred.make<void>()
      const positions = yield* Ref.make<ReadonlyArray<number>>([])
      yield* FactLog.use((log) => log.append(manyFacts(pageSize * 2 + pageSize / 2))).pipe(
        Effect.provide(behindLog(filename, reads))
      )

      const slow = yield* FactLog.use((log) => log.state(seenSeqs)).pipe(
        Effect.provide(FactLog.layer([]).pipe(Layer.provide(stalledRepo(filename, reading, latch, positions)))),
        Effect.forkChild
      )

      yield* Deferred.await(reading)
      const fast = yield* FactLog.use((log) => log.state(seenSeqs)).pipe(Effect.provide(behindLog(filename, reads)))
      const lastSeq = fast.at(-1) ?? 0
      yield* Deferred.succeed(latch, undefined)
      const slowState = yield* Fiber.join(slow)
      const stored = yield* Ref.get(positions)

      assert.deepStrictEqual(slowState, fast)
      assert.isTrue(stored.length > 0)
      assert.isTrue(stored.every((seq) => seq === lastSeq))
    }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer))
  )
})

const outageLog = withOutage.pipe(Layer.provideMerge(logAt(":memory:")))

const oneFact = (kind: string): NewFact => ({
  id: FactId.make("019ad3a0-0000-7000-8000-0000000000aa"),
  at: DateTime.makeUnsafe(0),
  kind: FactKind.make(kind),
  data: {}
})

describe("appending surely", () => {
  it.effect("a write that fails a few times lands once the log recovers", () =>
    Effect.gen(function* () {
      const log = yield* FactLog
      const outage = yield* Outage
      yield* outage.failNext(3)
      const writing = yield* Effect.forkChild(appendSurely(log, [oneFact("node.up")]))
      yield* TestClock.adjust("10 seconds")
      yield* Fiber.join(writing)

      assert.deepStrictEqual(
        (yield* log.after(Seq.make(0), 10)).map((fact) => fact.kind),
        ["node.up"]
      )
    }).pipe(Effect.provide(outageLog))
  )

  it.effect("a write the log never takes fails with FactUnrecorded naming its kinds", () =>
    Effect.gen(function* () {
      const log = yield* FactLog
      const outage = yield* Outage
      yield* outage.failNext(forever)
      const writing = yield* Effect.forkChild(Effect.flip(appendSurely(log, [oneFact("node.up")])))
      yield* TestClock.adjust("10 seconds")
      const error = yield* Fiber.join(writing)

      assert.strictEqual(error._tag, "FactUnrecorded")
      assert.deepStrictEqual(error.kinds, ["node.up"])
    }).pipe(Effect.provide(outageLog))
  )
})

const walkedBack = (
  log: typeof FactLog.Service,
  size: number,
  from: Seq,
  walked: ReadonlyArray<StoredFact>
): Effect.Effect<ReadonlyArray<StoredFact>, FactLogUnavailable> =>
  Effect.flatMap(log.before(from, size), (page) => {
    const oldest = page.at(-1)

    if (oldest === undefined || page.length < size) return Effect.succeed([...walked, ...page])

    return walkedBack(log, size, oldest.seq, [...walked, ...page])
  })

describe("FactLog read backwards", () => {
  it.effect.prop(
    "walking back a page at a time gives every fact once, newest first, and at gives exactly the positions asked",
    { batches: Batches, size: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 7 })) },
    ({ batches, size }) =>
      Effect.gen(function* () {
        const log = yield* FactLog
        yield* log.append(batches.flat().map(factOf))
        const whole = yield* log.after(Seq.make(0), Number.MAX_SAFE_INTEGER)
        const back = yield* walkedBack(log, size, Seq.make(Number.MAX_SAFE_INTEGER), [])
        const picked = whole.filter((_, index) => index % 2 === 0)
        const found = yield* log.at(picked.map((fact) => fact.seq))

        assert.deepStrictEqual(ids(back), ids(whole).toReversed())
        assert.deepStrictEqual(ids(found), ids(picked).toReversed())
      }).pipe(Effect.provide(logAt(":memory:")))
  )
})
