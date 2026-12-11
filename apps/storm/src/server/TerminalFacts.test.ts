import { TerminalState } from "@storm/sessions/Terminal.ts"
import { Ref } from "@storm/kernel/Ref.ts"
import { Actor } from "@storm/kernel/Actor.ts"
import { assert, describe, it } from "@effect/vitest"
import * as GraphFake from "@storm/graph/Fake.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { Terminals } from "@storm/sessions/Terminals.ts"
import * as TerminalsFake from "@storm/sessions/TerminalsFake.ts"
import { Timeline } from "@storm/timeline/Timeline.ts"
import { Effect, Exit, Fiber, Layer, Option, Schema } from "effect"
import { TestClock } from "effect/testing"
import type { TerminalId } from "@storm/kernel/Ids.ts"
import { start } from "@storm/primitives/Fact.ts"
import { Outage, forever, withOutage } from "@storm/primitives/FactLog.testing.ts"
import { SecureRandom } from "effect/crypto"
import * as LogTimeline from "./LogTimeline.ts"
import * as TerminalFacts from "./TerminalFacts.ts"

const shared = Layer.mergeAll(
  FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(":memory:"))),
  GraphFake.layer,
  SecureRandom.layerWebCrypto
)

const composed = Layer.mergeAll(
  TerminalFacts.over(TerminalsFake.layer),
  LogTimeline.layer(NodeName.make("shane"))
).pipe(Layer.provideMerge(shared))

describe("terminal starts and stops on the timeline", () => {
  it.live("opening and closing a terminal are rows by its owner that point at the terminal", () =>
    Effect.gen(function* () {
      const terminals = yield* Terminals

      const opened = yield* terminals.start({
        owner: NodeName.make("storm-lead"),
        size: { cols: 80, rows: 24 },
        title: "dev server"
      })

      yield* terminals.stop(opened.id)
      const facts = yield* Timeline.use((timeline) => timeline.facts({}))

      assert.deepStrictEqual(
        facts.map((fact) => [fact.kind, fact.actor, fact.slice, fact.text, fact.ref]),
        [
          [
            "terminal",
            Actor.cases.Node.make({ node: NodeName.make("storm-lead") }),
            NodeName.make("storm"),
            "closed a terminal: dev server",
            Ref.cases.TerminalRef.make({ terminal: opened.id })
          ],
          [
            "terminal",
            Actor.cases.Node.make({ node: NodeName.make("storm-lead") }),
            NodeName.make("storm"),
            "opened a terminal: dev server",
            Ref.cases.TerminalRef.make({ terminal: opened.id })
          ]
        ]
      )
    }).pipe(Effect.provide(composed), Effect.scoped)
  )
})

const outage = Layer.mergeAll(
  withOutage.pipe(Layer.provide(FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(":memory:"))))),
  SecureRandom.layerWebCrypto
)

const facing = TerminalFacts.over(TerminalsFake.layer).pipe(Layer.provideMerge(outage))

const request = { owner: NodeName.make("storm-lead"), size: { cols: 80, rows: 24 }, title: "dev server" }

const settled = Effect.fnUntraced(function* <A, E, R>(work: Effect.Effect<A, E, R>) {
  const running = yield* Effect.forkChild(work)
  yield* TestClock.adjust("10 seconds")

  return yield* Fiber.await(running)
})

const decodeTerminalFact = Schema.decodeUnknownOption(Schema.toCodecJson(TerminalFacts.TerminalFact))

const recorded = Effect.gen(function* () {
  const log = yield* FactLog
  const facts = yield* log.after(start, Number.MAX_SAFE_INTEGER).pipe(Effect.orDie)

  return facts.flatMap((fact) =>
    Option.toArray(Option.map(decodeTerminalFact(fact.data), ({ terminal }) => ({ kind: fact.kind, terminal })))
  )
})

const recordedAs = (kind: string) =>
  Effect.map(recorded, (facts) => facts.filter((fact) => fact.kind === kind).map((fact) => fact.terminal))

const runningIds = Effect.map(
  Terminals.use((terminals) => terminals.list(Option.none())),
  (all) => all.filter((terminal) => TerminalState.isAnyOf(["Running"])(terminal.state)).map((terminal) => terminal.id)
)

const failedTag = <A, E extends { readonly _tag: string }>(exit: Exit.Exit<A, E>) =>
  Option.map(Exit.findErrorOption(exit), (error) => error._tag)

describe("a terminal's fact is written before the terminal changes", () => {
  it.effect("when the fact log never takes the start, no terminal starts and the caller gets FactUnrecorded", () =>
    Effect.gen(function* () {
      const before = yield* runningIds
      yield* Outage.use((down) => down.failNext(forever))
      const exit = yield* settled(Terminals.use((terminals) => terminals.start(request)))
      yield* Outage.use((down) => down.recover)

      assert.deepStrictEqual(failedTag(exit), Option.some("FactUnrecorded"))
      const after = yield* runningIds
      const facts = yield* recorded

      assert.deepStrictEqual(after, before)
      assert.deepStrictEqual(facts, [])
    }).pipe(Effect.provide(facing))
  )

  it.effect("a start whose fact lands after a few failed writes starts the terminal it recorded", () =>
    Effect.gen(function* () {
      yield* Outage.use((down) => down.failNext(3))
      const started = yield* Effect.flatten(settled(Terminals.use((terminals) => terminals.start(request))))

      const facts = yield* recorded
      const running = yield* runningIds

      assert.deepStrictEqual(facts, [{ kind: "terminal.started", terminal: started.id }])
      assert.include(running, started.id)
    }).pipe(Effect.provide(facing))
  )

  it.effect("when the fact log never takes the stop, the terminal keeps running", () =>
    Effect.gen(function* () {
      const started = yield* Terminals.use((terminals) => terminals.start(request))
      yield* Outage.use((down) => down.failNext(forever))
      const exit = yield* settled(Terminals.use((terminals) => terminals.stop(started.id)))
      yield* Outage.use((down) => down.recover)

      assert.deepStrictEqual(failedTag(exit), Option.some("FactUnrecorded"))
      const running = yield* runningIds
      const stopped = yield* recordedAs("terminal.stopped")

      assert.include(running, started.id)
      assert.deepStrictEqual(stopped, [])
    }).pipe(Effect.provide(facing))
  )

  it.effect("a spawn that fails after its start was recorded records the failure under the same terminal", () =>
    Effect.gen(function* () {
      const exit = yield* settled(Terminals.use((terminals) => terminals.start({ ...request, command: [] })))
      const facts = yield* recorded

      assert.deepStrictEqual(failedTag(exit), Option.some("TerminalStartFailed"))
      assert.deepStrictEqual(
        facts.map((fact) => fact.kind),
        ["terminal.started", "terminal.start-failed"]
      )
      assert.strictEqual(new Set(facts.map((fact) => fact.terminal)).size, 1)
    }).pipe(Effect.provide(facing))
  )
})

const Pick = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 9 }))

const Step = Schema.Union([
  Schema.TaggedStruct("Start", {}),
  Schema.TaggedStruct("Stop", { pick: Pick }),
  Schema.TaggedStruct("Down", { writes: Pick })
]).pipe(Schema.toTaggedUnion("_tag"))

type Step = typeof Step.Type

type Played = { readonly started: ReadonlyArray<TerminalId>; readonly stopped: ReadonlyArray<TerminalId> }

const stillOpen = (played: Played) => played.started.filter((id) => !played.stopped.includes(id))

const startStep = Effect.fnUntraced(function* (played: Played) {
  const exit = yield* settled(Terminals.use((terminals) => terminals.start(request)))

  return Exit.match(exit, {
    onFailure: () => played,
    onSuccess: (terminal): Played => ({ ...played, started: [...played.started, terminal.id] })
  })
})

const stopStep = Effect.fnUntraced(function* (played: Played, pick: number) {
  const open = stillOpen(played)
  const target = open[pick % Math.max(open.length, 1)]

  if (target === undefined) return played
  const exit = yield* settled(Terminals.use((terminals) => terminals.stop(target)))

  return Exit.isSuccess(exit) ? { ...played, stopped: [...played.stopped, target] } : played
})

const play = (played: Played, step: Step) =>
  Step.match(step, {
    Start: () => startStep(played),
    Stop: (stop) => stopStep(played, stop.pick),
    Down: (down) =>
      Effect.as(
        Outage.use((failing) => failing.failNext(down.writes)),
        played
      )
  })

const sorted = (ids: ReadonlyArray<TerminalId>) => [...ids].toSorted()

describe("no terminal changes without its fact", () => {
  it.effect.prop(
    "the terminals running are exactly those whose start was recorded and whose stop was not",
    { steps: Schema.Array(Step) },
    ({ steps }) =>
      Effect.gen(function* () {
        const fixtures = yield* runningIds
        const played = yield* Effect.reduce(steps, (): Played => ({ started: [], stopped: [] }), play)
        yield* Outage.use((down) => down.recover)
        const startedFacts = yield* recordedAs("terminal.started")
        const stoppedFacts = yield* recordedAs("terminal.stopped")

        assert.deepStrictEqual(sorted(startedFacts), sorted(played.started))
        assert.deepStrictEqual(sorted(stoppedFacts), sorted(played.stopped))
        const running = yield* runningIds
        assert.deepStrictEqual(
          sorted(running),
          sorted([...fixtures, ...startedFacts.filter((id) => !stoppedFacts.includes(id))])
        )
      }).pipe(Effect.provide(facing))
  )
})
