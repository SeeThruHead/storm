import type { McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { type CallToolResult, CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js"
import { Cause, Effect, FiberSet, Option, Predicate, Schema, Stream } from "effect"
import { Tool, type Toolkit } from "effect/ai"
import type { agentTools } from "./AgentTools.ts"

type AgentToolkit = ReturnType<typeof agentTools>["toolkit"]
type Tools = AgentToolkit["tools"]
type Handled = Toolkit.WithHandler<Tools>

const listed = (tool: Tools[string]) => ({
  name: tool.name,
  description: tool.description ?? "",
  inputSchema: { ...Tool.getJsonSchema(tool), type: "object" as const }
})

const encodeJson = Schema.encodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))

const asText = (value: unknown) => (Predicate.isString(value) ? Effect.succeed(value) : encodeJson(value))

const answer = (value: unknown, isError: boolean) =>
  asText(value).pipe(Effect.map((text): CallToolResult => ({ content: [{ type: "text", text }], isError })))

const settle = (name: string, last: Option.Option<Tool.HandlerResult<Tools[string]>>) =>
  Option.match(last, {
    onNone: () => answer(`${name} returned nothing`, true),
    onSome: (result) => answer(result.encodedResult, result.isFailure)
  })

const call = (handled: Handled, name: string, params: unknown) => {
  if (!Object.hasOwn(handled.tools, name)) return answer(`There is no tool named ${name}`, true)

  return Schema.decodeUnknownEffect(Schema.Json)(params).pipe(
    Effect.flatMap((json) => handled.handle(name, json)),
    Effect.flatMap(Stream.runLast),
    Effect.flatMap((last) => settle(name, last)),
    Effect.catchCause((cause) => answer(Cause.pretty(cause), true)),
    Effect.orDie
  )
}

export const serve = Effect.fn("McpBridge.serve")(function* (name: string, toolkit: AgentToolkit) {
  const handled = yield* toolkit
  const run = yield* FiberSet.makeRuntimePromise()
  const server = new McpServer({ name, version: "1.0.0" })

  server.server.registerCapabilities({ tools: {} })
  server.server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: Object.values(toolkit.tools).map(listed) }))
  server.server.setRequestHandler(CallToolRequestSchema, (request) =>
    run(call(handled, request.params.name, request.params.arguments ?? {}))
  )

  const config: McpSdkServerConfigWithInstance = { type: "sdk", name, instance: server }

  return config
})
