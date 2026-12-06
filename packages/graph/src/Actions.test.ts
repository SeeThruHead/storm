import { assert, layer } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Stream } from "effect"
import { GraphActions } from "./Actions.ts"
import * as Fake from "./Fake.ts"
import { handlers } from "./Handlers.ts"

layer(serve(GraphActions, handlers.pipe(Layer.provide(Fake.layer))))("Graph over HTTP", (served) => {
  served.effect("answers every action from the fake", () =>
    Effect.gen(function* () {
      const graphApi = yield* client(GraphActions)
      const graph = yield* graphApi.GetGraph()
      const watched = yield* Stream.runCollect(Stream.take(graphApi.WatchGraph(), 1))
      const slices = yield* graphApi.ListSlices()
      const mapping = yield* graphApi.GetMapping()
      const processes = yield* graphApi.ListProcesses()
      const rewired = yield* graphApi.ApplyEdit({
        edit: {
          _tag: "Connect",
          edge: { kind: "talks", from: NodeName.make("shane"), to: NodeName.make("storm-lead") }
        }
      })
      const refused = yield* Effect.flip(
        graphApi.ApplyEdit({ edit: { _tag: "RemoveNode", name: NodeName.make("nobody") } })
      )

      assert.strictEqual(processes.fallback, "pm-preset")
      assert.strictEqual(rewired.edges.length, graph.edges.length + 1)
      assert.strictEqual(refused._tag, "EditRefused")

      assert.strictEqual(graph.nodes[NodeName.make("storm-pm")]?._tag, "Agent")
      assert.deepStrictEqual(Array.from(watched), [graph])
      assert.strictEqual(slices.length, 5)
      assert.strictEqual(mapping.rules.length, 7)
    })
  )
})
