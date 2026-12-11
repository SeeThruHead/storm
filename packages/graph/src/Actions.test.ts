import { assert, layer } from "@effect/vitest"
import { ActionKeys } from "@storm/framework/Once.ts"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { ActionKey, MarkId, NodeName } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { Effect, Fiber, Layer, Stream } from "effect"
import { GraphActions } from "./Actions.ts"
import { Edit } from "./Edit.ts"
import { decisionKind } from "./Events.ts"
import * as Fake from "./Fake.ts"
import { Flow } from "./Flow.ts"
import { Graph } from "./Graph.ts"
import { handlers } from "./Handlers.ts"
import * as Structure from "./Structure.ts"

const served = serve(GraphActions, handlers.pipe(Layer.provide([Fake.layer, ActionKeys.memory]))).pipe(
  Layer.provideMerge(Fake.layer)
)

const seenWhile = <A, E>(matches: (flow: Flow) => boolean, sending: Effect.Effect<A, E>) =>
  Effect.gen(function* () {
    const graph = yield* Graph

    const watching = yield* graph.flow.pipe(
      Stream.filter(matches),
      Stream.interruptWhen(Effect.sleep("300 millis")),
      Stream.runCollect,
      Effect.forkScoped
    )

    yield* Effect.sleep("20 millis")
    const sent = yield* sending
    const seen = yield* Fiber.join(watching)

    return { sent, seen: Array.from(seen) }
  }).pipe(Effect.scoped)

layer(served, { excludeTestServices: true })("Graph over HTTP", (it) => {
  it.effect("answers every action from the fake", () =>
    Effect.gen(function* () {
      const graphApi = yield* client(GraphActions)
      const graph = yield* graphApi.GetGraph()
      const watched = yield* Stream.runCollect(Stream.take(graphApi.WatchGraph(), 1))
      const slices = yield* graphApi.ListSlices()
      const mapping = yield* graphApi.GetMapping()
      const processes = yield* graphApi.ListProcesses()
      const drawn = yield* graphApi.GetGraphMermaid()
      const problems = yield* graphApi.ListGraphProblems()

      const rewired = yield* graphApi.ApplyEdit({
        edit: Edit.cases.Connect.make({
          edge: { kind: "talks", from: NodeName.make("shane"), to: NodeName.make("storm-lead") }
        })
      })

      const refused = yield* Effect.flip(
        graphApi.ApplyEdit({ edit: Edit.cases.RemoveNode.make({ name: NodeName.make("nobody") }) })
      )

      assert.strictEqual(processes.fallback, "pm-preset")
      assert.match(drawn, /^flowchart LR/)
      assert.include(drawn, '"storm-pm"')
      assert.deepStrictEqual(problems.filter(Structure.isRefusing), [])
      assert.strictEqual(rewired.edges.length, graph.edges.length + 1)
      assert.strictEqual(refused._tag, "EditRefused")

      assert.strictEqual(graph.nodes[NodeName.make("storm-pm")]?._tag, "Agent")
      assert.deepStrictEqual(Array.from(watched), [graph])
      assert.strictEqual(slices.length, 5)
      assert.strictEqual(mapping.rules.length, 7)
    })
  )

  it.effect("a window send retried with its key is sent once, and the retry answers with the first messages", () =>
    Effect.gen(function* () {
      const graphApi = yield* client(GraphActions)
      const window = NodeName.make("storm-window")
      const request = { window, text: "sent once", key: ActionKey.make("019ad3a0-0000-7000-8000-0000000000b1") }

      const { sent, seen } = yield* seenWhile(
        (flow) => Flow.isAnyOf(["MessageSent"])(flow) && flow.from === window && flow.text === "sent once",
        Effect.all([graphApi.SendFromWindow(request), graphApi.SendFromWindow(request)])
      )

      assert.deepStrictEqual(sent[1], sent[0])
      assert.strictEqual(seen.length, sent[0].length)
    })
  )

  it.effect("a mark retried with its id is made once, and the retry answers with the first mark", () =>
    Effect.gen(function* () {
      const graph = yield* Graph
      const graphApi = yield* client(GraphActions)
      const decided = yield* graph.record(NodeName.make("storm-pm"), { kind: decisionKind, text: "Ship on Friday" })

      const request = {
        event: decided.id,
        kind: decisionKind,
        mark: Mark.make("terrible"),
        id: MarkId.make("019ad3a0-0000-7000-8000-0000000000b2")
      }

      const { sent, seen } = yield* seenWhile(
        (flow) => Flow.isAnyOf(["EventMarked"])(flow) && flow.event === decided.id,
        Effect.all([graphApi.MarkEvent(request), graphApi.MarkEvent(request)])
      )

      assert.deepStrictEqual(sent[1], sent[0])
      assert.strictEqual(seen.length, 1)
    })
  )
})
