import type { McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { type CallToolResult, CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js"
import { Cause, Effect, FiberSet, Option, Predicate, Ref, Schema, Stream } from "effect"
import { Tool, type Toolkit } from "effect/ai"
import type { agentTools } from "./AgentTools.ts"

type Tools = ReturnType<typeof agentTools>["toolkit"]["tools"]

export type HandledTools = Toolkit.WithHandler<Tools>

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

const call = (handled: HandledTools, name: string, params: unknown) => {
  if (!Object.hasOwn(handled.tools, name)) return answer(`There is no tool named ${name}`, true)

  return Schema.decodeUnknownEffect(Schema.Json)(params).pipe(
    Effect.flatMap((json) => handled.handle(name, json)),
    Effect.flatMap(Stream.runLast),
    Effect.flatMap((last) => settle(name, last)),
    Effect.catchCause((cause) => answer(Cause.pretty(cause), true)),
    Effect.orDie
  )
}

export const serve = Effect.fn("McpBridge.serve")(function* (
  name: string,
  first: HandledTools,
  changes: Stream.Stream<HandledTools>
) {
  const current = yield* Ref.make(first)
  const run = yield* FiberSet.makeRuntimePromise()
  const server = new McpServer({ name, version: "1.0.0" })

  server.server.registerCapabilities({ tools: { listChanged: true } })
  server.server.setRequestHandler(ListToolsRequestSchema, () =>
    run(Ref.get(current).pipe(Effect.map((handled) => ({ tools: Object.values(handled.tools).map(listed) }))))
  )
  server.server.setRequestHandler(CallToolRequestSchema, (request) =>
    run(
      Ref.get(current).pipe(
        Effect.flatMap((handled) => call(handled, request.params.name, request.params.arguments ?? {}))
      )
    )
  )

  yield* changes.pipe(
    Stream.runForEach((next) =>
      Ref.set(current, next).pipe(Effect.andThen(Effect.sync(() => server.sendToolListChanged())))
    ),
    Effect.forkScoped
  )

  const config: McpSdkServerConfigWithInstance = { type: "sdk", name, instance: server }

  return config
})
