import { Context } from "effect"
import type { Effect, Option, Stream } from "effect"
import type { Page, TimelineCursor } from "./Actions.ts"
import type { Fact, FactFilter, FactSeq } from "./Fact.ts"

export class Timeline extends Context.Service<
  Timeline,
  {
    readonly facts: (filter: FactFilter) => Effect.Effect<ReadonlyArray<Fact>>
    readonly factsLive: (filter: FactFilter) => Stream.Stream<Fact>
    readonly factsFromNow: (filter: FactFilter) => Stream.Stream<Fact>
    readonly factsAfter: (filter: FactFilter, after: FactSeq) => Stream.Stream<Fact>
    readonly page: (filter: FactFilter, before: Option.Option<TimelineCursor>) => Effect.Effect<Page>
  }
>()("@storm/timeline/Timeline") {}
