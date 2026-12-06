import { assert, describe, it } from "@effect/vitest"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Option, Ref } from "effect"
import { SecureRandom } from "effect/crypto"
import { Terminals } from "../Terminals.ts"
import * as TerminalsFake from "../TerminalsFake.ts"
import { OutletName, agentTools } from "./AgentTools.ts"
import * as McpBridge from "./McpBridge.ts"

const worker = NodeName.make("storm-worker-3")
const lead = NodeName.make("storm-lead")

const terminals = TerminalsFake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto))

const connected = Effect.fn(function* () {
  const told = yield* Ref.make<ReadonlyArray<string>>([])
  const tellLead = {
    name: OutletName.make("tell_lead"),
    description: "Send a message to storm-lead.",
    send: (text: string) => Ref.update(told, (all) => [...all, text])
  }
  const tools = agentTools(worker, [tellLead])
  const config = yield* McpBridge.serve("storm", tools.toolkit).pipe(Effect.provide(tools.handlers))
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: "test", version: "1.0.0" })

  yield* Effect.promise(() => config.instance.connect(serverSide))
  yield* Effect.promise(() => client.connect(clientSide))
  yield* Effect.addFinalizer(() => Effect.promise(() => client.close()))

  return { client, told }
})

const firstText = (result: object) => JSON.stringify(result)

describe("an agent's tools over MCP", () => {
  it.live("lists one tool per outlet and the four terminal tools, and nothing for nodes it has no edge to", () =>
    Effect.gen(function* () {
      const { client } = yield* connected()
      const listed = yield* Effect.promise(() => client.listTools())

      assert.deepStrictEqual(
        listed.tools.map((tool) => tool.name),
        ["tell_lead", "start_terminal", "write_terminal", "read_terminal", "stop_terminal"]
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
})
