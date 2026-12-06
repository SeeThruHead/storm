import type { NodeName } from "@storm/kernel/Ids.ts"
import { FactLog, appendSurely } from "@storm/primitives/FactLog.ts"
import { Context, DateTime, Duration, Effect, HashMap, Layer, Option, Ref, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import type { Flow } from "./Flow.ts"
import { flowFact, isFlow } from "./Flow.ts"
import { type Progress, firstLook, renewedUntil, verdict } from "./Lease.ts"
import * as Queue from "./Queue.ts"
import type { Leased } from "./Queue.ts"

const retryAfter = Duration.seconds(1)

const waitFor = (from: DateTime.Utc, to: DateTime.Utc) =>
  Duration.millis(Math.max(0, DateTime.toEpochMillis(to) - DateTime.toEpochMillis(from)))

const settledFlow = (leased: Leased, progress: Progress, now: DateTime.Utc): Option.Option<Flow> => {
  const about = { at: now, queue: leased.queue, holder: leased.holder, item: leased.item.text, id: leased.item.id }
  const decided = verdict(leased, progress, now)
  if (decided === "renew") return Option.some({ _tag: "ItemRenewed", ...about, until: renewedUntil(leased.term, now) })
  if (decided === "lapse")
    return Option.some({ _tag: "ItemReleased", ...about, by: leased.queue, lapsed: leased.term.until })

  return Option.none()
}

export class Leases extends Context.Service<
  Leases,
  {
    readonly progressed: (node: NodeName) => Effect.Effect<void>
  }
>()("@storm/graph/Leases") {
  static readonly layer = Layer.effect(
    Leases,
    Effect.gen(function* () {
      const log = yield* FactLog
      const random = yield* SecureRandom.SecureRandom
      const progress = yield* Ref.make<Progress>(HashMap.empty())

      const written = (flow: Flow) =>
        flowFact(flow).pipe(
          Effect.provideService(SecureRandom.SecureRandom, random),
          Effect.flatMap((fact) => appendSurely(log, [fact]))
        )

      const tended = Effect.gen(function* () {
        const state = yield* log.state(Queue.queues)
        const now = yield* DateTime.now
        const seen = yield* Ref.get(progress)
        const flows = Queue.leasedIn(state).flatMap((leased) => Option.toArray(settledFlow(leased, seen, now)))
        yield* Effect.forEach(flows, written, { discard: true })
      })

      const looked = Effect.gen(function* () {
        const state = yield* log.state(Queue.queues)
        const now = yield* DateTime.now
        const next = firstLook(Queue.leasedIn(state), now)
        yield* Option.match(next, { onNone: () => Effect.never, onSome: (when) => Effect.sleep(waitFor(now, when)) })
      })

      const watching = Effect.forever(
        tended.pipe(
          Effect.andThen(looked),
          Effect.catch((failed) =>
            Effect.logWarning("leases not tended", failed).pipe(Effect.andThen(Effect.sleep(retryAfter)))
          )
        )
      )

      yield* Stream.merge(Stream.succeed(undefined), log.appended.pipe(Stream.filter(isFlow))).pipe(
        Stream.switchMap(() => Stream.fromEffect(watching)),
        Stream.runDrain,
        Effect.forkScoped
      )

      const progressed = Effect.fn("Leases.progressed")(function* (node: NodeName) {
        const now = yield* DateTime.now
        yield* Ref.update(progress, HashMap.set(node, now))
      })

      return Leases.of({ progressed })
    })
  )
}
