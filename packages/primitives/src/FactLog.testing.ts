import { Context, Effect, Layer, Ref } from "effect"
import type { NewFact } from "./Fact.ts"
import { FactLog, FactLogUnavailable } from "./FactLog.ts"

export const forever = Number.MAX_SAFE_INTEGER

type Failing = { readonly left: number; readonly hits: (facts: ReadonlyArray<NewFact>) => boolean }

const everyWrite = () => true

export class Outage extends Context.Service<
  Outage,
  {
    readonly failNext: (writes: number, hits?: (facts: ReadonlyArray<NewFact>) => boolean) => Effect.Effect<void>
    readonly recover: Effect.Effect<void>
  }
>()("@storm/primitives/FactLog/Outage") {}

const down = new FactLogUnavailable({ message: "the fact log is down" })

const fails = (failing: Failing, facts: ReadonlyArray<NewFact>): readonly [boolean, Failing] =>
  failing.left > 0 && failing.hits(facts) ? [true, { ...failing, left: failing.left - 1 }] : [false, failing]

export const withOutage = Layer.effectContext(
  Effect.gen(function* () {
    const log = yield* FactLog
    const failing = yield* Ref.make<Failing>({ left: 0, hits: everyWrite })

    const append = (facts: ReadonlyArray<NewFact>) =>
      Effect.flatMap(
        Ref.modify(failing, (now) => fails(now, facts)),
        (failed) => (failed ? Effect.fail(down) : log.append(facts))
      )

    return Context.make(FactLog, FactLog.of({ ...log, append })).pipe(
      Context.add(
        Outage,
        Outage.of({
          failNext: (writes, hits = everyWrite) => Ref.set(failing, { left: writes, hits }),
          recover: Ref.set(failing, { left: 0, hits: everyWrite })
        })
      )
    )
  })
)
