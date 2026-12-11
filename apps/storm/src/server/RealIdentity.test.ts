import { BunFileSystem } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { tokenCookie } from "@storm/framework/Identity.ts"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { start } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { Effect, FileSystem, Layer, Logger, Option, Queue, References } from "effect"
import { actions } from "../contract.ts"
import * as Api from "./Api.ts"
import * as Real from "./Real.ts"

const window = NodeName.make("storm-window")

const graph = {
  nodes: {
    shane: { _tag: "Human", display: "Shane" },
    storm: { _tag: "Group", display: "Storm", level: "slice", boundary: "home" },
    "storm-window": { _tag: "Window", in: "storm", owner: "shane" },
    "storm-pm": { _tag: "Agent", in: "storm", role: "PM" }
  },
  edges: [{ kind: "talks", from: "storm-window", to: "storm-pm" }]
}

const settings = (directory: string): Real.Settings => ({
  data: `${directory}/data`,
  graph: `${directory}/graph.json`,
  home: directory,
  shell: "/bin/bash",
  path: "/usr/bin:/bin",
  machine: "sthdev",
  terminals: "in-process",
  agents: Option.none()
})

const signedByPm = '"sender":{"_tag":"Node","node":"storm-pm"}'

describe("an agent's token on the real server", () => {
  it.live(
    "signs what the agent sends, and is in no fact, no log line and no refusal, even for a token a character off",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        yield* fs.writeFileString(`${directory}/graph.json`, JSON.stringify(graph))
        const lines = yield* Queue.unbounded<string>()

        const capture = Logger.make((options) => {
          Queue.offerUnsafe(lines, Logger.formatSimple.log(options))
        })

        const backing = Real.layer(settings(directory))
        const storm = serve(actions, Api.handlers.pipe(Layer.provide(backing)), backing)

        const { token, refusals } = yield* Effect.gen(function* () {
          const rpc = yield* client(actions, Option.none())
          const kept = yield* fs.readFileString(`${directory}/data/secrets/storm-pm/storm-token`)
          yield* rpc.SendFromWindow(
            { window, text: "Sent by the PM" },
            { headers: { authorization: `Bearer ${kept}` } }
          )
          const offByOne = `${kept.slice(0, -1)}${kept.endsWith("0") ? "1" : "0"}`

          const refused = yield* Effect.forEach(
            [{ authorization: `Bearer ${offByOne}` }, { cookie: `${tokenCookie}=${kept}x` }],
            (headers) => Effect.flip(rpc.SendFromWindow({ window, text: "Not sent" }, { headers }))
          )

          return { token: kept, refusals: refused.map((error) => JSON.stringify(error)) }
        }).pipe(Effect.provide(storm.pipe(Layer.provideMerge(Logger.layer([capture])))))

        const facts = yield* Effect.flatMap(Effect.service(FactLog), (log) => log.after(start, 10_000)).pipe(
          Effect.provide(FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(`${directory}/data/facts.db`))))
        )

        const logged = yield* Queue.takeAll(lines)
        const stem = token.slice(0, 16)

        assert.include(JSON.stringify(facts), signedByPm)
        assert.lengthOf(refusals, 2)
        assert.isTrue(refusals.every((refusal) => refusal.includes("Unidentified")))
        assert.isFalse(JSON.stringify(facts).includes(stem))
        assert.isAbove(logged.length, 0)
        assert.isFalse(logged.some((line) => line.includes(stem)))
        assert.isFalse(refusals.some((refusal) => refusal.includes(stem)))
      }).pipe(
        Effect.scoped,
        Effect.provide(BunFileSystem.layer),
        Effect.provideService(References.MinimumLogLevel, "All")
      ),
    { timeout: 30_000 }
  )
})
