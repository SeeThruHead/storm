import { Context } from "effect"
import type { Effect, Stream } from "effect"
import type { Graph, Mapping, Slice } from "./Graph.ts"

export class Topology extends Context.Service<
  Topology,
  {
    readonly graph: Effect.Effect<Graph>
    readonly graphChanges: Stream.Stream<Graph>
    readonly slices: Effect.Effect<ReadonlyArray<Slice>>
    readonly mapping: Effect.Effect<Mapping>
  }
>()("@storm/topology/Topology") {}
