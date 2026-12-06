import { BunFileSystem } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { NodeKinds } from "@storm/graph/NodeKind.ts"
import type { Message, NodeContext } from "@storm/graph/NodeKind.ts"
import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import * as TerminalsFake from "@storm/sessions/TerminalsFake.ts"
import { DateTime, Duration, Effect, FileSystem, Layer, Option, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { actions } from "../contract.ts"
import * as Api from "./Api.ts"
import * as Real from "./Real.ts"

const graph = {
  nodes: {
    shane: { _tag: "Human", display: "Shane" },
    storm: { _tag: "Group", display: "Storm", level: "slice", boundary: "home" }
  },
  edges: []
}

const guest = NodeName.make("guest")
const shane = NodeName.make("shane")

const realStorm = (directory: string) =>
  serve(
    actions,
    Api.handlers.pipe(
      Layer.provide(
        Real.layer({
          data: `${directory}/data`,
          graph: `${directory}/graph.json`,
          home: directory,
          shell: "/bin/bash",
          path: "/usr/bin:/bin",
          agents: Option.none()
        })
      )
    )
  )

describe("the real composition", () => {
  it.live(
    "comes back after a restart with the graph as it was edited, its agent nodes up and quiet",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        yield* fs.writeFileString(`${directory}/graph.json`, JSON.stringify(graph))

        const before = yield* Effect.gen(function* () {
          const storm = yield* client(actions)
          yield* storm.ApplyEdit({ edit: { _tag: "AddNode", name: guest, node: { _tag: "Human", display: "Guest" } } })

          return yield* storm.ApplyEdit({
            edit: { _tag: "Connect", edge: { kind: "talks", from: shane, to: guest } }
          })
        }).pipe(Effect.provide(realStorm(directory)))

        const after = yield* Effect.gen(function* () {
          const storm = yield* client(actions)

          return yield* storm.GetGraph()
        }).pipe(Effect.provide(realStorm(directory)))

        assert.deepStrictEqual(after, before)
        assert.strictEqual(after.nodes[NodeName.make("storm-lead")]?._tag, "Agent")
        assert.isTrue(after.edges.some((edge) => edge.from === shane && edge.to === guest))
      }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer)),
    { timeout: 30_000 }
  )
})

const lead = NodeName.make("storm-lead")

const asleep: NodeContext = {
  name: lead,
  node: Effect.succeedNone,
  outlets: Effect.succeed([]),
  outletChanges: Stream.empty
}

const letter: Message = {
  id: MessageId.make("01937f6e-8c00-7000-8000-000000000001"),
  from: shane,
  to: lead,
  along: "talks",
  at: DateTime.makeUnsafe(0),
  text: "are you there?"
}

const agentNeeds = Layer.mergeAll(
  FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(":memory:"))),
  TerminalsFake.layer
).pipe(Layer.provideMerge(SecureRandom.layerWebCrypto))

describe("agent nodes in the real composition", () => {
  it.live("never finish taking a letter until Claude auth is set, so it waits in the mailbox", () =>
    Effect.gen(function* () {
      const kinds = yield* NodeKinds
      const taken = yield* kinds
        .of("Agent")
        .receive(asleep, letter)
        .pipe(Effect.timeoutOption(Duration.millis(200)))

      assert.isTrue(Option.isNone(taken))
    }).pipe(Effect.provide(Real.agentKinds(Option.none()).pipe(Layer.provide(agentNeeds))))
  )
})
