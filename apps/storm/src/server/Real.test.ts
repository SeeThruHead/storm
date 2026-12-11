import { TranscriptEntry } from "@storm/sessions/Session.ts"
import { Actor } from "@storm/kernel/Actor.ts"
import { EventRefused } from "@storm/graph/Events.ts"
import { BunFileSystem } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { Definition, Node } from "@storm/graph/Definition.ts"
import { flowKind } from "@storm/graph/Flow.ts"
import { NodeKinds } from "@storm/graph/NodeKind.ts"
import * as Structure from "@storm/graph/Structure.ts"
import type { Message, NodeContext } from "@storm/graph/NodeKind.ts"
import { FactId, MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { Sessions } from "@storm/sessions/Sessions.ts"
import * as TerminalsFake from "@storm/sessions/TerminalsFake.ts"
import * as Asks from "@storm/sessions/agent/Asks.ts"
import { SessionLedger } from "@storm/sessions/agent/AgentSession.ts"
import { ClaudeSessionId } from "@storm/sessions/agent/ClaudeCode.ts"
import * as FactLedger from "@storm/sessions/agent/FactLedger.ts"
import { DateTime, Duration, Effect, Fiber, FileSystem, Layer, Option, Predicate, Schema, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { actions } from "../contract.ts"
import * as Api from "./Api.ts"
import * as AgentStates from "./AgentStates.ts"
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

const actorName = (actor: Actor): string => (Actor.isAnyOf(["Node"])(actor) ? actor.node : actor.name)

const realStorm = (directory: string) =>
  serve(
    actions,
    Api.handlers.pipe(
      Layer.provide(
        Real.layer({
          data: `${directory}/data`,
          graph: `${directory}/graph.json`,
          terminals: "in-process",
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

  it.live(
    "keeps a changed node, an undone edit and a new mapping across a restart, each change on the timeline by the caller who made it",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        yield* fs.writeFileString(`${directory}/graph.json`, JSON.stringify(graph))
        const lead = NodeName.make("storm-lead")

        const mapped = yield* Effect.gen(function* () {
          const storm = yield* client(actions)
          const now = yield* storm.GetGraph()
          const node = now.nodes[lead]

          if (!Predicate.isTagged(node, "Agent")) return yield* Effect.die("storm-lead is not an agent")
          yield* storm.ApplyEdit({ edit: { _tag: "ChangeNode", name: lead, node: { ...node, brief: "Leads Storm" } } })
          const guestNode = { _tag: "Human", display: "Guest" } as const
          yield* storm.ApplyEdit({ edit: { _tag: "AddNode", name: guest, node: guestNode } })
          yield* storm.ApplyEdits({ edits: [{ _tag: "RemoveNode", name: guest }] })
          const mapping = yield* storm.GetMapping()

          return yield* storm.SetMapping({ mapping: { ...mapping, name: "edited", rules: mapping.rules.slice(1) } })
        }).pipe(Effect.provide(realStorm(directory)))

        const after = yield* Effect.gen(function* () {
          const storm = yield* client(actions)
          const graphNow = yield* storm.GetGraph()
          const mapping = yield* storm.GetMapping()
          const facts = yield* storm.ListFacts({ filter: {} })

          return { graphNow, mapping, said: facts.map((fact) => `${actorName(fact.actor)}: ${fact.text}`) }
        }).pipe(Effect.provide(realStorm(directory)))

        const leadAfter = after.graphNow.nodes[lead]
        assert.strictEqual(Predicate.isTagged(leadAfter, "Agent") ? leadAfter.brief : undefined, "Leads Storm")
        assert.isFalse(guest in after.graphNow.nodes)
        assert.deepStrictEqual(after.mapping, mapped)
        assert.includeMembers(after.said, [
          "tester: changed storm-lead",
          "tester: added guest",
          "tester: removed guest",
          "tester: changed the screen mapping to edited"
        ])
      }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer)),
    { timeout: 30_000 }
  )
})

const lead = NodeName.make("storm-lead")

const asleep: NodeContext = {
  name: lead,
  node: Effect.succeedNone,
  outlets: Effect.succeed([]),
  outletChanges: Stream.empty,
  progressed: Effect.void,
  record: (event) => Effect.fail(new EventRefused({ node: lead, kind: event.kind, message: "asleep" }))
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
  TerminalsFake.layer,
  Asks.unanswered,
  AgentStates.layer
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
      TranscriptEntry.isAnyOf(["UserTurn", "AgentTurn"])(entry)
        ? `${entry._tag}: ${entry.text}`
        : TranscriptEntry.isAnyOf(["ToolCall"])(entry)
          ? entry.tool
          : entry._tag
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

const nextSession = ClaudeSessionId.make("982ff6a1-99c2-4718-86f4-5e493dfc5a1d")

const withStormPm = {
  nodes: { ...graph.nodes, "storm-pm": { _tag: "Agent", in: "storm", role: "PM" } },
  edges: []
}

const realLayer = (directory: string) =>
  Real.layer({
    data: `${directory}/data`,
    graph: `${directory}/graph.json`,
    terminals: "in-process",
    home: directory,
    shell: "/bin/bash",
    path: "/usr/bin:/bin",
    machine: "sthdev",
    agents: Option.none()
  })

const shownEntry = (entry: TranscriptEntry): string => {
  if (TranscriptEntry.isAnyOf(["UserTurn", "AgentTurn"])(entry)) return `${entry._tag}: ${entry.text}`

  if (TranscriptEntry.isAnyOf(["ToolCall"])(entry)) return entry.tool

  return entry._tag
}

const oneTurn = [
  "UserTurn: storm-window: Hi storm-pm, this is a test from the deploy. Reply with one short sentence saying you can hear me.",
  "tell_storm_window",
  "AgentTurn: I sent Shane a one-line reply through storm-window saying I can hear him clearly."
]

describe("an agent's chat in the real composition", () => {
  it.live(
    "is open before the agent's first turn, and every turn arrives live, even one Claude writes to a new session file",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        const projects = `${directory}/.claude/projects/-storm-pm`
        yield* fs.writeFileString(`${directory}/graph.json`, JSON.stringify(withStormPm))
        yield* fs.makeDirectory(`${directory}/data`, { recursive: true })
        yield* fs.makeDirectory(projects, { recursive: true })

        const chat = Effect.gen(function* () {
          const sessions = yield* Sessions
          const ledger = yield* SessionLedger
          const [conversation] = yield* sessions.sessions(stormPm)
          const opened = yield* Effect.fromNullishOr(conversation)
          const live = yield* sessions.transcript(opened.id).pipe(Stream.take(6), Stream.runCollect, Effect.forkScoped)

          yield* fs.copyFile(fixture, `${projects}/${claudeSession}.jsonl`)
          yield* ledger.recordSession(stormPm, claudeSession)
          yield* Effect.sleep(Duration.seconds(1))
          yield* fs.copyFile(fixture, `${projects}/${nextSession}.jsonl`)
          yield* ledger.recordSession(stormPm, nextSession)
          const entries = yield* Fiber.join(live)
          const [again] = yield* sessions.sessions(stormPm)
          const statuses = yield* sessions.agents

          return { opened, entries: Array.from(entries).map(shownEntry), again, statuses }
        }).pipe(Effect.provide(FactLedger.layer.pipe(Layer.provideMerge(realLayer(directory)))))

        const seen = yield* chat

        assert.strictEqual(seen.opened.turns, 0)
        assert.deepStrictEqual(seen.entries, [...oneTurn, ...oneTurn])
        assert.strictEqual(seen.again?.id, seen.opened.id)
        assert.strictEqual(seen.again?.turns, 2)
        assert.deepStrictEqual(
          seen.statuses.map((status) => [status.agent, status.session]),
          [[stormPm, seen.opened.id]]
        )
      }).pipe(Effect.scoped, Effect.provide([BunFileSystem.layer, SecureRandom.layerWebCrypto])),
    { timeout: 30_000 }
  )

  it.effect("ships with only slices that hold someone, so no empty group shows in the sidebar", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const text = yield* fs.readFileString(new URL("../../graph.json", import.meta.url).pathname)
      const shipped = yield* Schema.decodeEffect(Schema.fromJsonString(Definition))(text)
      const placed = Structure.of(shipped)

      const empty = Object.entries(shipped.nodes)
        .filter(([, node]) => Node.isAnyOf(["Group"])(node) && node.level === "slice")
        .map(([name]) => NodeName.make(name))
        .filter((name) => Structure.members(placed, name).length === 0)

      assert.deepStrictEqual(empty, [])
      assert.deepStrictEqual(Structure.problems(shipped), [])
    }).pipe(Effect.provide(BunFileSystem.layer))
  )

  it.live("refuses to start on a graph whose edge names a node that is not there, saying which", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const broken = { ...graph, edges: [...graph.edges, { kind: "talks", from: "shane", to: "ghost" }] }
      yield* fs.writeFileString(`${directory}/graph.json`, JSON.stringify(broken))

      const refused = yield* Effect.flip(Effect.provide(Effect.void, realStorm(directory)))

      assert.strictEqual(refused._tag, "GraphUnsound")
      assert.include(refused.message, "shane is set to talk to ghost, but there is no node ghost.")
    }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer))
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

const withWindow = {
  nodes: {
    ...withStormPm.nodes,
    "storm-window": { _tag: "Window", in: "storm", owner: "shane" }
  },
  edges: []
}

const replyToShane = (facts: string) =>
  Effect.gen(function* () {
    const log = yield* FactLog
    const at = yield* DateTime.now
    yield* log.append([
      {
        id: FactId.make("01900000-0000-7000-8000-00000000a001"),
        at,
        kind: flowKind,
        data: {
          _tag: "MessageSent",
          at: DateTime.formatIso(at),
          from: "storm-pm",
          to: "storm-window",
          along: "talks",
          text: "The sidebar is done."
        }
      }
    ])
  }).pipe(Effect.provide(FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(facts)))))

const inboxNow = Effect.flatMap(client(actions), (storm) => storm.ListInbox())

describe("the inbox in the real composition", () => {
  it.live(
    "shows an agent's reply to Shane's window, and marking it done holds across a restart",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        yield* fs.writeFileString(`${directory}/graph.json`, JSON.stringify(withWindow))
        yield* fs.makeDirectory(`${directory}/data`, { recursive: true })
        yield* replyToShane(`${directory}/data/facts.db`)

        const before = yield* Effect.gen(function* () {
          const storm = yield* client(actions)
          const [item] = yield* storm.ListInbox()
          const opened = yield* Effect.fromNullishOr(item)
          yield* storm.MarkDone({ item: opened.id })

          return opened
        }).pipe(Effect.provide(realStorm(directory)))

        const after = yield* inboxNow.pipe(Effect.provide(realStorm(directory)))

        assert.deepStrictEqual(
          [before.kind, before.text, before.from, before.state._tag],
          ["result", "The sidebar is done.", { _tag: "Node", node: "storm-pm" }, "Open"]
        )
        assert.deepStrictEqual(
          after.map((item) => [item.id, item.state._tag]),
          [[before.id, "Done"]]
        )
      }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer)),
    { timeout: 30_000 }
  )
})
