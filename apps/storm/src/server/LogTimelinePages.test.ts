import { assert, describe, it } from "@effect/vitest"
import { decisionKind } from "@storm/graph/Events.ts"
import * as GraphFake from "@storm/graph/Fake.ts"
import { Flow, flowKind } from "@storm/graph/Flow.ts"
import { Graph } from "@storm/graph/Graph.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { FactId, NodeName, generateId } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import type { NewFact } from "@storm/primitives/Fact.ts"
import { FactLog, pageSize } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { sessionStarted } from "@storm/sessions/agent/FactLedger.ts"
import type { Page, TimelineCursor } from "@storm/timeline/Actions.ts"
import * as Counts from "@storm/timeline/Counts.ts"
import { FactSeq } from "@storm/timeline/Fact.ts"
import type { Fact } from "@storm/timeline/Fact.ts"
import { countsOf } from "@storm/timeline/Paging.ts"
import { Timeline } from "@storm/timeline/Timeline.ts"
import { DateTime, Effect, Fiber, HashMap, Layer, Option, Ref, Schema, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import * as LogTimeline from "./LogTimeline.ts"

const node = (name: string) => NodeName.make(name)

const home = node("shane")

const agents = ["storm-pm", "storm-lead", "homelab-keeper"] as const

const encodeFlow = Schema.encodeEffect(Schema.toCodecJson(Flow))

const started = Effect.fnUntraced(function* (index: number) {
  const id = yield* generateId(FactId)

  const fact: NewFact = {
    id,
    at: DateTime.makeUnsafe(1_800_000_000_000 + index * 60_000),
    kind: sessionStarted,
    data: { agent: agents[index % agents.length] ?? "storm-pm" }
  }

  return fact
})

const flowFact = Effect.fnUntraced(function* (flow: Flow) {
  const id = yield* generateId(FactId)
  const data = yield* encodeFlow(flow).pipe(Effect.orDie)
  const fact: NewFact = { id, at: flow.at, kind: flowKind, data }

  return fact
})

const counted =
  (read: Ref.Ref<number>) =>
  <A, E>(rows: Effect.Effect<ReadonlyArray<A>, E>) =>
    Effect.tap(rows, (found) => Ref.update(read, (was) => was + found.length))

const rowsRead = (read: Ref.Ref<number>) =>
  Layer.effect(
    FactLogRepo,
    Effect.map(FactLogRepo.use(Effect.succeed), (repo) =>
      FactLogRepo.of({
        ...repo,
        after: (seq, limit) => counted(read)(repo.after(seq, limit)),
        before: (seq, limit) => counted(read)(repo.before(seq, limit)),
        at: (seqs) => counted(read)(repo.at(seqs))
      })
    )
  ).pipe(Layer.provide(FactLogRepo.sqlite(":memory:")))

const storm = (read: Ref.Ref<number>) =>
  LogTimeline.layer(home).pipe(
    Layer.provideMerge(FactLog.layer([]).pipe(Layer.provide(rowsRead(read)))),
    Layer.provideMerge(GraphFake.layer),
    Layer.provideMerge(SecureRandom.layerWebCrypto)
  )

const slipsIn = (fact: NewFact, slipped: Ref.Ref<boolean>) =>
  Layer.effect(
    FactLogRepo,
    Effect.map(FactLogRepo.use(Effect.succeed), (repo) =>
      FactLogRepo.of({
        ...repo,
        before: (seq, limit) =>
          Effect.flatMap(Ref.getAndSet(slipped, true), (done) =>
            done ? repo.before(seq, limit) : Effect.andThen(repo.insert([fact]), repo.before(seq, limit))
          )
      })
    )
  ).pipe(Layer.provide(FactLogRepo.sqlite(":memory:")))

const stormWhere = (repo: Layer.Layer<FactLogRepo>) =>
  LogTimeline.layer(home).pipe(
    Layer.provideMerge(FactLog.layer([]).pipe(Layer.provide(repo))),
    Layer.provideMerge(GraphFake.layer),
    Layer.provideMerge(SecureRandom.layerWebCrypto)
  )

type Walk = { readonly pages: ReadonlyArray<Page>; readonly reads: ReadonlyArray<number> }

const walked: (
  read: Ref.Ref<number>,
  before: Option.Option<TimelineCursor>,
  sofar: Walk
) => Effect.Effect<Walk, never, Timeline> = Effect.fnUntraced(function* (
  read: Ref.Ref<number>,
  before: Option.Option<TimelineCursor>,
  sofar: Walk
) {
  const timeline = yield* Timeline
  yield* Ref.set(read, 0)
  const page = yield* timeline.page({}, before)
  const rows = yield* Ref.get(read)
  const next = { pages: [...sofar.pages, page], reads: [...sofar.reads, rows] }

  if (page.older === undefined) return next

  return yield* walked(read, Option.some(page.older), next)
})

const ids = (facts: ReadonlyArray<Fact>) => facts.map((fact) => fact.id)

const tallyShape = (tally: HashMap.HashMap<Counts.CountKey, number>) =>
  Array.from(tally).toSorted(([left], [right]) => left.localeCompare(right))

describe("the timeline in pages", () => {
  it.live(
    "walking a log many pages long gives every row once, newest first, reading at most a page each time once the counts have caught up in the background",
    () =>
      Effect.gen(function* () {
        const read = yield* Ref.make(0)
        const count = pageSize * 2 + 37

        const result = yield* Effect.gen(function* () {
          const log = yield* FactLog

          const facts = yield* Effect.forEach(
            Array.from({ length: count }, (_, index) => index),
            started
          )

          yield* log.append(facts).pipe(Effect.orDie)
          yield* Effect.sleep("1500 millis")
          const walk = yield* walked(read, Option.none(), { pages: [], reads: [] })
          const whole = yield* Timeline.use((timeline) => timeline.facts({}))

          return { walk, whole }
        }).pipe(Effect.provide(storm(read)))

        const rows = result.walk.pages.flatMap((page) => page.facts)

        assert.deepStrictEqual(ids(rows), ids(result.whole))
        assert.strictEqual(rows.length, count)
        assert.strictEqual(result.walk.pages.length, 3)
        assert.isTrue(result.walk.reads.every((rowsInRequest) => rowsInRequest <= pageSize))
        assert.isDefined(result.walk.pages[0]?.counts)
        assert.isTrue(result.walk.pages.slice(1).every((page) => page.counts === undefined))
      })
  )

  it.effect("the first page's counts equal counting every row by kind, actor and slice", () =>
    Effect.gen(function* () {
      const read = yield* Ref.make(0)

      const result = yield* Effect.gen(function* () {
        const log = yield* FactLog

        const facts = yield* Effect.forEach(
          Array.from({ length: pageSize + 11 }, (_, index) => index),
          started
        )

        yield* Effect.forEach([facts.slice(0, 200), facts.slice(200)], (batch) => log.append(batch).pipe(Effect.orDie))
        const first = yield* Timeline.use((timeline) => timeline.page({}, Option.none()))
        const whole = yield* Timeline.use((timeline) => timeline.facts({}))

        return { first, whole }
      }).pipe(Effect.provide(storm(read)))

      const counts = result.first.counts ?? Counts.empty

      assert.deepStrictEqual(tallyShape(counts.total), tallyShape(countsOf(result.whole).total))
    })
  )

  it.live(
    "a fact written between reading the counts and reading the rows is in neither, and watching after the counts gives it",
    () =>
      Effect.gen(function* () {
        const slipped = yield* Ref.make(false)
        const late = yield* started(9).pipe(Effect.provide(SecureRandom.layerWebCrypto))

        const result = yield* Effect.gen(function* () {
          const log = yield* FactLog
          const facts = yield* Effect.forEach([0, 1, 2], started)
          yield* log.append(facts).pipe(Effect.orDie)
          const first = yield* Timeline.use((timeline) => timeline.page({}, Option.none()))

          const after = yield* Timeline.use((timeline) =>
            timeline.factsAfter({}, first.countedTo ?? FactSeq.make(0)).pipe(Stream.take(1), Stream.runCollect)
          )

          return { first, after: Array.from(after) }
        }).pipe(Effect.scoped, Effect.provide(stormWhere(slipsIn(late, slipped))))

        const counts = result.first.counts ?? Counts.empty
        const total = Array.from(counts.total).reduce((sum, [, n]) => sum + n, 0)
        const didSlip = yield* Ref.get(slipped)

        assert.isTrue(didSlip)
        assert.strictEqual(result.first.facts.length, 3)
        assert.strictEqual(total, 3)
        assert.notInclude(ids(result.first.facts), late.id)
        assert.deepStrictEqual(ids(result.after), [late.id])
      })
  )

  it.effect("a marks filter pages over the decisions whose latest mark is chosen", () =>
    Effect.gen(function* () {
      const read = yield* Ref.make(0)

      const shown = yield* Effect.gen(function* () {
        const log = yield* FactLog
        const graph = yield* Graph
        const decide = (text: string) => graph.record(node("storm-pm"), { kind: decisionKind, text })
        const kept = yield* decide("Keep the composer at the bottom")
        const questioned = yield* decide("Hold the deploy")
        const settled = yield* decide("Ship on Fridays")

        const markedAs = (decided: typeof kept, mark: string) =>
          graph.mark({ event: decided.id, kind: decisionKind, mark: Mark.make(mark) }, owner)

        const marks = yield* Effect.all([
          markedAs(questioned, "question"),
          markedAs(settled, "question"),
          markedAs(settled, "fine")
        ])

        const facts = yield* Effect.forEach([kept, questioned, settled, ...marks], flowFact)
        yield* log.append(facts).pipe(Effect.orDie)

        const waiting = yield* Timeline.use((timeline) =>
          timeline.page({ marks: ["unmarked", "question"] }, Option.none())
        )

        return waiting.facts.map((fact) => fact.text)
      }).pipe(Effect.provide(storm(read)))

      assert.deepStrictEqual(shown, ["Hold the deploy", "Keep the composer at the bottom"])
    })
  )

  it.live("watching from now gives only what happens after, once", () =>
    Effect.gen(function* () {
      const read = yield* Ref.make(0)

      const seen = yield* Effect.gen(function* () {
        const log = yield* FactLog
        const before = yield* started(0)
        yield* log.append([before]).pipe(Effect.orDie)

        const watching = yield* Timeline.use((timeline) =>
          timeline.factsFromNow({}).pipe(Stream.take(1), Stream.runCollect, Effect.forkScoped)
        )

        yield* Effect.sleep("50 millis")
        const after = yield* started(1)
        yield* log.append([after]).pipe(Effect.orDie)
        const rows = yield* Fiber.join(watching)

        return { rows: Array.from(rows).map((fact) => fact.id), after: after.id }
      }).pipe(Effect.scoped, Effect.provide(storm(read)))

      assert.deepStrictEqual(seen.rows, [seen.after])
    })
  )
})
