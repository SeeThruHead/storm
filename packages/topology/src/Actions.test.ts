import { assert, layer } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Stream } from "effect"
import { TopologyActions } from "./Actions.ts"
import * as Fake from "./Fake.ts"
import { handlers } from "./Handlers.ts"

layer(serve(TopologyActions, handlers.pipe(Layer.provide(Fake.layer))))("Topology over HTTP", (served) => {
  served.effect("answers every action from the fake", () =>
    Effect.gen(function* () {
      const topology = yield* client(TopologyActions)
      const graph = yield* topology.GetGraph()
      const watched = yield* Stream.runCollect(Stream.take(topology.WatchGraph(), 1))
      const slices = yield* topology.ListSlices()
      const mapping = yield* topology.GetMapping()

      assert.strictEqual(graph.nodes[NodeName.make("storm-pm")]?._tag, "Agent")
      assert.deepStrictEqual(Array.from(watched), [graph])
      assert.strictEqual(slices.length, 5)
      assert.strictEqual(mapping.rules.length, 4)
    })
  )
})
