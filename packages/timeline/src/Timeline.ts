import { Context } from "effect"
import type { Effect, Stream } from "effect"
import type { Fact, FactFilter } from "./Fact.ts"

export class Timeline extends Context.Service<
  Timeline,
  {
    readonly facts: (filter: FactFilter) => Effect.Effect<ReadonlyArray<Fact>>
    readonly factsLive: (filter: FactFilter) => Stream.Stream<Fact>
  }
>()("@storm/timeline/Timeline") {}
