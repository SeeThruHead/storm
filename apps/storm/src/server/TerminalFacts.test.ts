import { assert, describe, it } from "@effect/vitest"
import * as GraphFake from "@storm/graph/Fake.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { Terminals } from "@storm/sessions/Terminals.ts"
import * as TerminalsFake from "@storm/sessions/TerminalsFake.ts"
import { Timeline } from "@storm/timeline/Timeline.ts"
import { Effect, Layer } from "effect"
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
  LogTimeline.over(LogTimeline.nothingElse, NodeName.make("shane")).pipe(Layer.provide(LogTimeline.fromLog))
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
            { _tag: "Node", node: NodeName.make("storm-lead") },
            NodeName.make("storm"),
            "closed a terminal: dev server",
            { _tag: "TerminalRef", terminal: opened.id }
          ],
          [
            "terminal",
            { _tag: "Node", node: NodeName.make("storm-lead") },
            NodeName.make("storm"),
            "opened a terminal: dev server",
            { _tag: "TerminalRef", terminal: opened.id }
          ]
        ]
      )
    }).pipe(Effect.provide(composed), Effect.scoped)
  )
})
