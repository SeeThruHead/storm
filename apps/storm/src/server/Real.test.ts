import { BunFileSystem } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, FileSystem, Layer, Option } from "effect"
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
