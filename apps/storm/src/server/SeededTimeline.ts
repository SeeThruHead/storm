import { Flow, flowKind } from "@storm/graph/Flow.ts"
import { Graph } from "@storm/graph/Graph.ts"
import { FactId, NodeName, generateId } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { Fact } from "@storm/timeline/Fact.ts"
import * as TimelineFake from "@storm/timeline/Fake.ts"
import { Timeline } from "@storm/timeline/Timeline.ts"
import { Effect, Layer, Schema, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import * as LogTimeline from "./LogTimeline.ts"

const encodeFact = Schema.encodeEffect(Schema.toCodecJson(Fact))

const encodeFlow = Schema.encodeEffect(Schema.toCodecJson(Flow))

const seeding = Layer.effectDiscard(
  Effect.gen(function* () {
    const log = yield* FactLog
    const graph = yield* Graph
    const scripted = yield* Timeline
    const random = yield* SecureRandom.SecureRandom

    const seeded = Effect.fnUntraced(function* (fact: Fact) {
      const data = yield* encodeFact(fact)
      yield* log.append([{ id: fact.id, at: fact.at, kind: LogTimeline.seededKind, data }])
    }, Effect.orDie)

    const forwarded = Effect.fnUntraced(function* (flow: Flow) {
      const id = yield* generateId(FactId).pipe(Effect.provideService(SecureRandom.SecureRandom, random))
      const data = yield* encodeFlow(flow)
      yield* log.append([{ id, at: flow.at, kind: flowKind, data }])
    }, Effect.orDie)

    const first = yield* scripted.facts({})
    yield* Effect.forEach(first.toReversed(), seeded)
    yield* scripted.factsFromNow({}).pipe(Stream.runForEach(seeded), Effect.forkScoped({ startImmediately: true }))
    yield* graph.flow.pipe(Stream.runForEach(forwarded), Effect.forkScoped({ startImmediately: true }))
  })
).pipe(Layer.provide(TimelineFake.layer))

export const layer = (home: NodeName) => LogTimeline.layer(home).pipe(Layer.provide(seeding))

export const home = NodeName.make("shane")
