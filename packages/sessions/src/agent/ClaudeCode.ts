import type { McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk"
import { Context, Data, Effect, Schema } from "effect"
import type { Option, Stream } from "effect"

export const ClaudeSessionId = Schema.NonEmptyString.pipe(Schema.brand("ClaudeSessionId"))

export type ClaudeSessionId = typeof ClaudeSessionId.Type

export type HarnessEvent = Data.TaggedEnum<{
  Started: { readonly session: ClaudeSessionId }
  Said: { readonly text: string }
  Called: { readonly tool: string; readonly input: ToolInput }
  Finished: { readonly failed: boolean }
}>

export const HarnessEvent = Data.taggedEnum<HarnessEvent>()

export class HarnessFailed extends Schema.TaggedError<HarnessFailed, { readonly brand: unique symbol }>()(
  "HarnessFailed",
  { message: Schema.String }
) {}

export type Opening = {
  readonly resume: Option.Option<ClaudeSessionId>
  readonly brief: string
  readonly workdir?: string
  readonly tools: McpSdkServerConfigWithInstance
  readonly prompts: Stream.Stream<string>
}

export class ClaudeCode extends Context.Service<
  ClaudeCode,
  {
    readonly open: (opening: Opening) => Stream.Stream<HarnessEvent, HarnessFailed>
  }
>()("@storm/sessions/agent/ClaudeCode") {}

const TextBlock = Schema.Struct({ type: Schema.Literal("text"), text: Schema.String })
const ToolInput = Schema.Record(Schema.String, Schema.Unknown)

export type ToolInput = typeof ToolInput.Type

const ToolUseBlock = Schema.Struct({ type: Schema.Literal("tool_use"), name: Schema.String, input: ToolInput })
const OtherBlock = Schema.Struct({ type: Schema.String })
const Block = Schema.Union([TextBlock, ToolUseBlock, OtherBlock])

const Init = Schema.Struct({
  type: Schema.Literal("system"),
  subtype: Schema.Literal("init"),
  session_id: ClaudeSessionId
})

const Assistant = Schema.Struct({
  type: Schema.Literal("assistant"),
  parent_tool_use_id: Schema.NullOr(Schema.String),
  message: Schema.Struct({ content: Schema.Array(Block) })
})

const Result = Schema.Struct({ type: Schema.Literal("result"), is_error: Schema.Boolean })

const Other = Schema.Struct({ type: Schema.String })

export const SdkMessage = Schema.Union([Init, Assistant, Result, Other])

export type SdkMessage = typeof SdkMessage.Type

const isInit = Schema.is(Init)
const isAssistant = Schema.is(Assistant)
const isResult = Schema.is(Result)
const isText = Schema.is(TextBlock)
const isToolUse = Schema.is(ToolUseBlock)

const fromBlock = (block: typeof Block.Type): ReadonlyArray<HarnessEvent> => {
  if (isText(block)) return [HarnessEvent.Said({ text: block.text })]

  if (isToolUse(block)) return [HarnessEvent.Called({ tool: block.name, input: block.input })]

  return []
}

const fromAssistant = (message: typeof Assistant.Type): ReadonlyArray<HarnessEvent> =>
  message.parent_tool_use_id === null ? message.message.content.flatMap(fromBlock) : []

export const eventsOf = (message: SdkMessage): ReadonlyArray<HarnessEvent> => {
  if (isInit(message)) return [HarnessEvent.Started({ session: message.session_id })]

  if (isAssistant(message)) return fromAssistant(message)

  if (isResult(message)) return [HarnessEvent.Finished({ failed: message.is_error })]

  return []
}

export const decode = (message: unknown) =>
  Schema.decodeUnknownEffect(SdkMessage)(message).pipe(
    Effect.mapBoth({
      onSuccess: eventsOf,
      onFailure: (error) => new HarnessFailed({ message: error.message })
    })
  )
