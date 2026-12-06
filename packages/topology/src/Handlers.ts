import { Effect } from "effect"
import { TopologyActions } from "./Actions.ts"
import { Topology } from "./Topology.ts"

export const handlers = TopologyActions.toLayer(
  Effect.gen(function* () {
    const topology = yield* Topology

    return TopologyActions.of({
      GetGraph: () => topology.graph,
      WatchGraph: () => topology.graphChanges,
      ListSlices: () => topology.slices,
      GetMapping: () => topology.mapping
    })
  })
)
