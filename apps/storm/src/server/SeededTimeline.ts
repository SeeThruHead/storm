import { Ref } from "@storm/kernel/Ref.ts"
import { Actor } from "@storm/kernel/Actor.ts"
import { Flow, flowKind } from "@storm/graph/Flow.ts"
import { Graph } from "@storm/graph/Graph.ts"
import { FactId, NodeName, generateId } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { Fact } from "@storm/timeline/Fact.ts"
import type { FactKind } from "@storm/timeline/Fact.ts"
import * as TimelineFake from "@storm/timeline/Fake.ts"
import { Timeline } from "@storm/timeline/Timeline.ts"
import { DateTime, Duration, Effect, Layer, Schema, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import * as LogTimeline from "./LogTimeline.ts"

const encodeFact = Schema.encodeEffect(Schema.toCodecJson(Fact))

const encodeFlow = Schema.encodeEffect(Schema.toCodecJson(Flow))

const decodeFact = Schema.decodeUnknownEffect(Fact)

export const SeedCount = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(Schema.brand("SeedCount"))

export type SeedCount = typeof SeedCount.Type

export const noSeeds = SeedCount.make(0)

const seededKinds: ReadonlyArray<FactKind> = ["message", "queue", "error", "ticket"]

const seededSpan = Duration.hours(3)

export const seededText = (k: number): string => `seeded event ${k}`

const seededFact = Effect.fnUntraced(function* (k: number, count: SeedCount, now: DateTime.Utc) {
  const id = yield* generateId(FactId)
  const before = Duration.toMillis(seededSpan) * (1 - k / count)

  return yield* decodeFact({
    id,
    at: DateTime.subtractDuration(now, Duration.millis(before)),
    slice: "storm",
    actor: Actor.cases.Node.make({ node: NodeName.make("storm-pm") }),
    kind: seededKinds[k % seededKinds.length],
    text: seededText(k),
    ref: Ref.cases.RoomRef.make({ slice: NodeName.make("storm") })
  }).pipe(Effect.orDie)
})

const seededFacts = (count: SeedCount, now: DateTime.Utc) =>
  Effect.forEach(
    Array.from({ length: count }, (_, index) => index + 1),
    (k) => seededFact(k, count, now)
  )

const seeding = (seeds: SeedCount) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const log = yield* FactLog
      const graph = yield* Graph
      const scripted = yield* Timeline
      const random = yield* SecureRandom.SecureRandom

      const entryOf = Effect.fnUntraced(function* (fact: Fact) {
        const data = yield* encodeFact(fact)

        return { id: fact.id, at: fact.at, kind: LogTimeline.seededKind, data }
      }, Effect.orDie)

      const seeded = (fact: Fact) => Effect.flatMap(entryOf(fact), (entry) => log.append([entry]).pipe(Effect.orDie))

      const forwarded = Effect.fnUntraced(function* (flow: Flow) {
        const id = yield* generateId(FactId).pipe(Effect.provideService(SecureRandom.SecureRandom, random))
        const data = yield* encodeFlow(flow)
        yield* log.append([{ id, at: flow.at, kind: flowKind, data }])
      }, Effect.orDie)

      const first = yield* scripted.facts({})
      yield* Effect.forEach(first.toReversed(), seeded)
      const now = yield* DateTime.now
      const extra = yield* seededFacts(seeds, now).pipe(Effect.provideService(SecureRandom.SecureRandom, random))
      const entries = yield* Effect.forEach(extra, entryOf)
      yield* entries.length === 0 ? Effect.void : log.append(entries).pipe(Effect.orDie, Effect.asVoid)
      yield* scripted.factsFromNow({}).pipe(Stream.runForEach(seeded), Effect.forkScoped({ startImmediately: true }))
      yield* graph.flow.pipe(Stream.runForEach(forwarded), Effect.forkScoped({ startImmediately: true }))
    })
  ).pipe(Layer.provide(TimelineFake.layer))

export const layer = (home: NodeName, seeds: SeedCount = noSeeds) =>
  LogTimeline.layer(home).pipe(Layer.provide(seeding(seeds)))

export const home = NodeName.make("shane")

export class SeedsRefused extends Schema.TaggedError<SeedsRefused, { readonly brand: unique symbol }>()(
  "SeedsRefused",
  { message: Schema.NonEmptyString }
) {}

export const seedsFor = (backend: "fake" | "real", seeds: SeedCount): Effect.Effect<SeedCount, SeedsRefused> =>
  backend === "fake" || seeds === 0
    ? Effect.succeed(seeds)
    : Effect.fail(
        new SeedsRefused({
          message:
            "STORM_SEED_FACTS seeds made-up events, so it runs only with STORM_BACKEND=fake, never on a real fact log."
        })
      )
