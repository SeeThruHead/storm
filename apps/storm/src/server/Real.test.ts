import { BunFileSystem } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { NodeKinds } from "@storm/graph/NodeKind.ts"
import type { Message, NodeContext } from "@storm/graph/NodeKind.ts"
import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import * as TerminalsFake from "@storm/sessions/TerminalsFake.ts"
import { SessionLedger } from "@storm/sessions/agent/AgentSession.ts"
import { ClaudeSessionId } from "@storm/sessions/agent/ClaudeCode.ts"
import * as FactLedger from "@storm/sessions/agent/FactLedger.ts"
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
          machine: "sthdev",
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

const fixture = new URL(import.meta.resolve("@storm/sessions/agent/fixtures/storm-pm-session.jsonl")).pathname

const claudeSession = ClaudeSessionId.make("f450afcc-a863-4183-9fd9-bd5acbcb8a6f")

const stormPm = NodeName.make("storm-pm")

const recordSession = (facts: string) =>
  SessionLedger.use((ledger) => ledger.recordSession(stormPm, claudeSession)).pipe(
    Effect.provide(
      FactLedger.layer.pipe(
        Layer.provide(FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(facts)))),
        Layer.provide(SecureRandom.layerWebCrypto)
      )
    )
  )

const chatSoFar = Effect.gen(function* () {
  const storm = yield* client(actions)
  const sessions = yield* storm.ListSessions({ agent: stormPm })
  const latest = yield* Effect.fromNullishOr(sessions[0])
  const entries = yield* storm.WatchTranscript({ session: latest.id }).pipe(Stream.take(3), Stream.runCollect)

  return {
    session: latest.id,
    turns: latest.turns,
    entries: Array.from(entries).map((entry) =>
      entry._tag === "ToolCall" ? entry.tool : `${entry._tag}: ${entry.text}`
    )
  }
})

describe("agent sessions in the real composition", () => {
  it.live(
    "serve an agent's chat from its own Claude session, and the same chat comes back after a restart",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        const projects = `${directory}/.claude/projects/-storm-pm`
        yield* fs.writeFileString(`${directory}/graph.json`, JSON.stringify(graph))
        yield* fs.makeDirectory(`${directory}/data`, { recursive: true })
        yield* fs.makeDirectory(projects, { recursive: true })
        yield* fs.copyFile(fixture, `${projects}/${claudeSession}.jsonl`)
        yield* recordSession(`${directory}/data/facts.db`)

        const before = yield* chatSoFar.pipe(Effect.provide(realStorm(directory)))
        const after = yield* chatSoFar.pipe(Effect.provide(realStorm(directory)))

        assert.deepStrictEqual(before.entries, [
          "UserTurn: storm-window: Hi storm-pm, this is a test from the deploy. Reply with one short sentence saying you can hear me.",
          "tell_storm_window",
          "AgentTurn: I sent Shane a one-line reply through storm-window saying I can hear him clearly."
        ])
        assert.strictEqual(before.turns, 1)
        assert.deepStrictEqual(after, before)
      }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer)),
    { timeout: 30_000 }
  )
})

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
