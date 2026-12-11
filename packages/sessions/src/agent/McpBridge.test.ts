import { assert, describe, it } from "@effect/vitest"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { ToolListChangedNotificationSchema } from "@modelcontextprotocol/sdk/types.js"
import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { Deferred, Effect, Layer, Option, Queue, Ref, Schema, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { Terminals } from "../Terminals.ts"
import * as TerminalsFake from "../TerminalsFake.ts"
import { Human } from "./Human.ts"
import { NotRecorded, decision } from "./Records.ts"
import type { Record } from "./Records.ts"
import { type Outlet, OutletName, OutletRefused, handledTools } from "./AgentTools.ts"
import * as McpBridge from "./McpBridge.ts"

const sentAs = Schema.decodeSync(MessageId)("0190a000-0000-7000-8000-000000000001")

const worker = NodeName.make("storm-worker-3")
const lead = NodeName.make("storm-lead")

const terminals = Layer.merge(TerminalsFake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto)), Human.unanswered)

const connected = Effect.fn(function* () {
  const told = yield* Ref.make<ReadonlyArray<string>>([])

  const tellLead = {
    name: OutletName.make("tell_lead"),
    description: "Send a message to storm-lead.",
    send: (text: string) =>
      Effect.as(
        Ref.update(told, (all) => [...all, text]),
        sentAs
      )
  }

  const recorded = yield* Ref.make<ReadonlyArray<Record>>([])

  const record = (made: Record) =>
    made.kind === decision
      ? Ref.update(recorded, (all) => [...all, made])
      : Effect.fail(new NotRecorded({ message: `No "${made.kind}" event for storm-worker-3.` }))

  const rewired = yield* Queue.unbounded<ReadonlyArray<Outlet>>()
  const toolNeeds = yield* Effect.context<Terminals | Human>()
  const first = yield* handledTools(worker, [tellLead], record)

  const changes = Stream.fromQueue(rewired).pipe(
    Stream.mapEffect((outlets) => handledTools(worker, outlets, record)),
    Stream.provideContext(toolNeeds)
  )

  const config = yield* McpBridge.serve("storm", first, changes)
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: "test", version: "1.0.0" })
  const changed = yield* Deferred.make<void>()

  client.setNotificationHandler(ToolListChangedNotificationSchema, () => {
    Deferred.doneUnsafe(changed, Effect.void)
  })

  yield* Effect.promise(() => config.instance.connect(serverSide))
  yield* Effect.promise(() => client.connect(clientSide))
  yield* Effect.addFinalizer(() => Effect.promise(() => client.close()))

  return {
    client,
    told,
    recorded,
    rewire: (outlets: ReadonlyArray<Outlet>) => Queue.offer(rewired, outlets),
    listChanged: Deferred.await(changed)
  }
})

const refusing = (name: string) => ({
  name: OutletName.make(name),
  description: `Send a message to ${name}.`,
  send: (_text: string) => Effect.fail(new OutletRefused({ outlet: OutletName.make(name), reason: "the edge was cut" }))
})

const firstText = (result: object) => JSON.stringify(result)

describe("an agent's tools over MCP", () => {
  it.live(
    "lists one tool per outlet, the four terminal tools, the two asks and the two records, and nothing for nodes it has no edge to",
    () =>
      Effect.gen(function* () {
        const { client } = yield* connected()
        const listed = yield* Effect.promise(() => client.listTools())

        assert.deepStrictEqual(
          listed.tools.map((tool) => tool.name),
          [
            "tell_lead",
            "start_terminal",
            "write_terminal",
            "read_terminal",
            "stop_terminal",
            "ask",
            "ask_secret",
            "record_decision",
            "record_event"
          ]
        )
        assert.deepStrictEqual(listed.tools[0]?.inputSchema.required, ["text"])
      }).pipe(Effect.scoped, Effect.provide(terminals))
  )

  it.live("a call to an outlet tool sends the text along that edge", () =>
    Effect.gen(function* () {
      const { client, told } = yield* connected()

      const result = yield* Effect.promise(() =>
        client.callTool({ name: "tell_lead", arguments: { text: "sto-lknt step 2 is pushed" } })
      )

      assert.strictEqual(result.isError, false)
      const sent = yield* Ref.get(told)

      assert.deepStrictEqual(sent, ["sto-lknt step 2 is pushed"])
    }).pipe(Effect.scoped, Effect.provide(terminals))
  )

  it.live("one record_decision call records the decision, and a kind the graph refuses comes back as an error", () =>
    Effect.gen(function* () {
      const { client, recorded } = yield* connected()

      const decided = yield* Effect.promise(() =>
        client.callTool({
          name: "record_decision",
          arguments: { what: "Poll the holder socket", why: "It is cheap", alternatives: ["inotify"] }
        })
      )

      const refused = yield* Effect.promise(() =>
        client.callTool({ name: "record_event", arguments: { kind: "shipped", text: "It went out" } })
      )

      const kept = yield* Ref.get(recorded)

      assert.strictEqual(decided.isError, false)
      assert.deepStrictEqual(kept, [
        { kind: decision, text: "Poll the holder socket", why: "It is cheap", alternatives: ["inotify"] }
      ])
      assert.strictEqual(refused.isError, true)
      assert.include(firstText(refused), "NotRecorded")
    }).pipe(Effect.scoped, Effect.provide(terminals))
  )

  it.live("an empty message is refused before it is sent, as a result the model can read", () =>
    Effect.gen(function* () {
      const { client, told } = yield* connected()
      const result = yield* Effect.promise(() => client.callTool({ name: "tell_lead", arguments: { text: "" } }))

      assert.strictEqual(result.isError, true)
      assert.include(firstText(result), "ToolParameterValidationError")
      const sent = yield* Ref.get(told)

      assert.deepStrictEqual(sent, [])
    }).pipe(Effect.scoped, Effect.provide(terminals))
  )

  it.live("a terminal the agent starts is its own, and one owned by another node is refused", () =>
    Effect.gen(function* () {
      const { client } = yield* connected()

      const started = yield* Effect.promise(() =>
        client.callTool({ name: "start_terminal", arguments: { command: ["bash"], title: "scratch" } })
      )

      const mine = yield* Terminals.use((all) => all.list(Option.some(worker)))
      const leads = yield* Terminals.use((all) => all.list(Option.some(lead)))

      const refused = yield* Effect.promise(() =>
        client.callTool({ name: "write_terminal", arguments: { id: leads[0]?.id, text: "rm -rf ~\n" } })
      )

      assert.strictEqual(started.isError, false)
      assert.include(
        mine.map((terminal) => terminal.title),
        "scratch"
      )
      assert.strictEqual(refused.isError, true)
      assert.include(firstText(refused), "is not one of your terminals")
    }).pipe(Effect.scoped, Effect.provide(terminals))
  )

  it.live("a tool name the agent was not given answers as an error, not a crash", () =>
    Effect.gen(function* () {
      const { client } = yield* connected()
      const result = yield* Effect.promise(() => client.callTool({ name: "tell_pm", arguments: { text: "hi" } }))

      assert.strictEqual(result.isError, true)
      assert.include(firstText(result), "There is no tool named tell_pm")
    }).pipe(Effect.scoped, Effect.provide(terminals))
  )

  it.live("rewiring the graph changes the agent's send tools in the live session and tells Claude so", () =>
    Effect.gen(function* () {
      const { client, rewire, listChanged } = yield* connected()

      yield* rewire([refusing("tell_storm_pm")])
      yield* listChanged

      const listed = yield* Effect.promise(() => client.listTools())

      assert.deepStrictEqual(
        listed.tools.map((tool) => tool.name),
        [
          "tell_storm_pm",
          "start_terminal",
          "write_terminal",
          "read_terminal",
          "stop_terminal",
          "ask",
          "ask_secret",
          "record_decision",
          "record_event"
        ]
      )
    }).pipe(Effect.scoped, Effect.provide(terminals))
  )

  it.live("a send along an edge cut mid-call comes back to the model as refused", () =>
    Effect.gen(function* () {
      const { client, rewire, listChanged } = yield* connected()

      yield* rewire([refusing("tell_storm_pm")])
      yield* listChanged

      const result = yield* Effect.promise(() =>
        client.callTool({ name: "tell_storm_pm", arguments: { text: "hello" } })
      )

      assert.strictEqual(result.isError, true)
      assert.include(firstText(result), "the edge was cut")
    }).pipe(Effect.scoped, Effect.provide(terminals))
  )
})
