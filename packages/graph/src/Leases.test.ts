import { BunFileSystem } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { start } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { DateTime, Duration, Effect, FileSystem, Layer, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { TestClock } from "effect/testing"
import { Flow, flowFact, isFlow } from "./Flow.ts"
import { Leases } from "./Leases.ts"
import * as Queue from "./Queue.ts"

const queue = NodeName.make("tickets")
const worker = NodeName.make("worker")
const id = MessageId.make("01a24b5b-0000-7000-8000-000000000001")
const lease = Duration.minutes(10)

const leasesOn = (filename: string) =>
  Leases.layer.pipe(
    Layer.provideMerge(FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(filename)))),
    Layer.provideMerge(SecureRandom.layerWebCrypto)
  )

const written = Effect.fnUntraced(function* (flow: Flow) {
  const log = yield* FactLog
  const fact = yield* flowFact(flow)
  yield* log.append([fact]).pipe(Effect.orDie)
})

const takenWithLease = Effect.gen(function* () {
  const at = yield* DateTime.now
  yield* written(Flow.cases.ItemEnqueued.make({ at, queue, item: "a ticket", id }))
  yield* written(
    Flow.cases.ItemTaken.make({
      at,
      queue,
      by: worker,
      item: "a ticket",
      id,
      until: DateTime.addDuration(at, lease)
    })
  )
})

const settle = Effect.forEach(Array.from({ length: 50 }), () => Effect.yieldNow, { discard: true })

const minutesPass = (minutes: number) => TestClock.adjust(Duration.minutes(minutes)).pipe(Effect.andThen(settle))

const holder = Effect.gen(function* () {
  const log = yield* FactLog
  const state = yield* log.state(Queue.queues).pipe(Effect.orDie)

  return Option.map(Queue.holdOf(state, queue, id), (hold) => hold.holder)
})

const flowOf = Schema.decodeUnknownOption(Schema.toCodecJson(Flow))

const trail = Effect.gen(function* () {
  const log = yield* FactLog
  const facts = yield* log.after(start, Number.MAX_SAFE_INTEGER).pipe(Effect.orDie)

  return facts
    .filter(isFlow)
    .flatMap((fact) => Option.toArray(flowOf(fact.data)))
    .flatMap((flow) => (Flow.isAnyOf(["ItemRenewed", "ItemReleased"])(flow) ? [flow._tag] : []))
})

const progressed = Effect.flatMap(Leases, (leases) => leases.progressed(worker))

describe("Leases", () => {
  it.effect("an item whose holder writes nothing goes back to waiting once its lease runs out, and not before", () =>
    Effect.gen(function* () {
      yield* takenWithLease
      yield* settle
      yield* minutesPass(9)
      const beforeItRunsOut = yield* holder
      yield* minutesPass(1)
      const afterItRunsOut = yield* holder
      const flows = yield* trail

      assert.deepStrictEqual(beforeItRunsOut, Option.some(worker))
      assert.deepStrictEqual(afterItRunsOut, Option.none())
      assert.deepStrictEqual(flows, ["ItemReleased"])
    }).pipe(Effect.provide(leasesOn(":memory:")))
  )

  it.effect("a holder that keeps writing keeps its item across many leases, renewed and never taken back", () =>
    Effect.gen(function* () {
      yield* takenWithLease
      yield* settle
      yield* Effect.forEach(Array.from({ length: 12 }), () => progressed.pipe(Effect.andThen(minutesPass(5))), {
        discard: true
      })

      const kept = yield* trail
      const stillHolding = yield* holder

      assert.deepStrictEqual(stillHolding, Option.some(worker))
      assert.isAbove(kept.length, 0)
      assert.isTrue(kept.every((flow) => flow === "ItemRenewed"))
    }).pipe(Effect.provide(leasesOn(":memory:")))
  )

  it.effect("a turn that runs but writes nothing loses its item a whole lease after its last write", () =>
    Effect.gen(function* () {
      yield* takenWithLease
      yield* settle
      yield* minutesPass(1)
      yield* progressed
      yield* minutesPass(4)
      const renewedOnce = yield* trail
      yield* minutesPass(9)
      const stillHeld = yield* holder
      yield* minutesPass(1)
      const lost = yield* holder
      const flows = yield* trail

      assert.deepStrictEqual(renewedOnce, ["ItemRenewed"])
      assert.deepStrictEqual(stillHeld, Option.some(worker))
      assert.deepStrictEqual(lost, Option.none())
      assert.deepStrictEqual(flows, ["ItemRenewed", "ItemReleased"])
    }).pipe(Effect.provide(leasesOn(":memory:")))
  )

  it.effect("a lease that runs out while Storm is stopped is taken back as soon as Storm starts", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const facts = `${directory}/facts.db`
      yield* Effect.scoped(
        Layer.build(leasesOn(facts)).pipe(Effect.flatMap((built) => takenWithLease.pipe(Effect.provide(built))))
      )
      yield* TestClock.adjust(Duration.minutes(30))

      const afterRestart = yield* Effect.gen(function* () {
        yield* settle

        return yield* holder
      }).pipe(Effect.provide(leasesOn(facts)))

      assert.deepStrictEqual(afterRestart, Option.none())
    }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer))
  )
})
