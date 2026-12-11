import { Option, Predicate, Schema } from "effect"

export const Say = Schema.Struct({ say: Schema.NonEmptyString })

export const Call = Schema.Struct({ call: Schema.NonEmptyString, input: Schema.Record(Schema.String, Schema.Unknown) })

export const Step = Schema.Union([Say, Call])

export type Step = typeof Step.Type

export const Turn = Schema.Struct({ when: Schema.NonEmptyString, steps: Schema.NonEmptyArray(Step) })

export type Turn = typeof Turn.Type

export const Script = Schema.Struct({ turns: Schema.Array(Turn) })

export type Script = typeof Script.Type

export const isCall = Schema.is(Call)

export const Recording = Schema.Struct({
  claudeCodeVersion: Schema.String,
  toClaude: Schema.Array(Schema.Unknown),
  fromClaude: Schema.Array(Schema.Unknown),
  sessionFile: Schema.Array(Schema.Unknown)
})

export type Recording = typeof Recording.Type

type Fields = Readonly<Record<string, unknown>>

const fieldsOf = (value: unknown): Fields => (Predicate.isObject(value) && !Array.isArray(value) ? value : {})

const at = (value: unknown, key: string): unknown => fieldsOf(value)[key]

const firstBlockType = (message: unknown): unknown => {
  const content = at(at(message, "message"), "content")

  if (!Array.isArray(content)) return Predicate.isString(content) ? "string" : undefined

  return at(content[0], "type")
}

export type Kind =
  | "init"
  | "initialized"
  | "assistant-text"
  | "assistant-tool_use"
  | "mcp-call"
  | "tool-result"
  | "result"
  | "file-user"
  | "file-assistant-text"
  | "file-assistant-tool_use"
  | "file-tool-result"

const assistantKinds: Readonly<Record<string, Kind>> = { text: "assistant-text", tool_use: "assistant-tool_use" }

const fileAssistantKinds: Readonly<Record<string, Kind>> = {
  text: "file-assistant-text",
  tool_use: "file-assistant-tool_use"
}

const kindIn = (kinds: Readonly<Record<string, Kind>>, block: unknown): Option.Option<Kind> =>
  Option.fromNullishOr(Predicate.isString(block) ? kinds[block] : undefined)

export const kindOf = (message: unknown, inFile: boolean): Option.Option<Kind> => {
  const type = at(message, "type")
  const block = firstBlockType(message)

  if (inFile && type === "user") return Option.some(block === "string" ? "file-user" : "file-tool-result")

  if (inFile && type === "assistant") return kindIn(fileAssistantKinds, block)

  if (type === "system" && at(message, "subtype") === "init") return Option.some("init")

  if (type === "control_response") return Option.some("initialized")

  if (type === "assistant") return kindIn(assistantKinds, block)

  if (type === "control_request" && at(at(message, "request"), "subtype") === "mcp_message")
    return Option.some("mcp-call")

  if (type === "user") return Option.some("tool-result")

  if (type === "result") return Option.some("result")

  return Option.none()
}

export type Templates = Readonly<Record<Kind, Fields>>

const firstOf = (messages: ReadonlyArray<unknown>, inFile: boolean, kind: Kind) =>
  fieldsOf(messages.find((message) => Option.contains(kindOf(message, inFile), kind)))

export const templatesOf = (recording: Recording): Templates => {
  const wire = (kind: Kind) => firstOf(recording.fromClaude, false, kind)
  const file = (kind: Kind) => firstOf(recording.sessionFile, true, kind)

  return {
    init: wire("init"),
    initialized: wire("initialized"),
    "assistant-text": wire("assistant-text"),
    "assistant-tool_use": wire("assistant-tool_use"),
    "mcp-call": wire("mcp-call"),
    "tool-result": wire("tool-result"),
    result: wire("result"),
    "file-user": file("file-user"),
    "file-assistant-text": file("file-assistant-text"),
    "file-assistant-tool_use": file("file-assistant-tool_use"),
    "file-tool-result": file("file-tool-result")
  }
}

export type Ids = {
  readonly session: string
  readonly uuid: string
  readonly parent: string | null
  readonly at: string
  readonly cwd: string
}

export type Block =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "tool_use"; readonly id: string; readonly name: string; readonly input: Fields }

export type ToolResult = { readonly toolUseId: string; readonly content: ReadonlyArray<unknown> }

const withMessage = (template: Fields, message: Fields): Fields => ({
  ...template,
  message: { ...fieldsOf(template["message"]), ...message }
})

const firstContent = (template: Fields): unknown => {
  const content = at(template["message"], "content")

  return Array.isArray(content) ? content[0] : {}
}

const blockFrom = (template: Fields, block: Block): Fields => ({ ...fieldsOf(firstContent(template)), ...block })

export const initialized = (templates: Templates, requestId: string): Fields => ({
  ...templates.initialized,
  response: { ...fieldsOf(templates.initialized["response"]), request_id: requestId }
})

export const init = (templates: Templates, ids: Ids, tools: ReadonlyArray<string>): Fields => ({
  ...templates.init,
  session_id: ids.session,
  uuid: ids.uuid,
  cwd: ids.cwd,
  tools
})

const assistantKind = (block: Block): Kind => (block.type === "text" ? "assistant-text" : "assistant-tool_use")

const fileAssistantKind = (block: Block): Kind =>
  block.type === "text" ? "file-assistant-text" : "file-assistant-tool_use"

export const assistant = (templates: Templates, ids: Ids, block: Block, messageId: string): Fields => {
  const template = templates[assistantKind(block)]

  return {
    ...withMessage(template, { id: messageId, content: [blockFrom(template, block)] }),
    session_id: ids.session,
    uuid: ids.uuid,
    parent_tool_use_id: null
  }
}

export const mcpCall = (
  templates: Templates,
  requestId: string,
  server: string,
  call: { readonly id: number; readonly name: string; readonly input: Fields; readonly toolUseId: string }
): Fields => {
  const template = templates["mcp-call"]
  const request = fieldsOf(template["request"])
  const message = fieldsOf(request["message"])
  const params = fieldsOf(message["params"])

  return {
    ...template,
    request_id: requestId,
    request: {
      ...request,
      server_name: server,
      message: {
        ...message,
        id: call.id,
        params: {
          ...params,
          name: call.name,
          arguments: call.input,
          _meta: { ...fieldsOf(params["_meta"]), "claudecode/toolUseId": call.toolUseId, progressToken: call.id }
        }
      }
    }
  }
}

export const toolResult = (templates: Templates, ids: Ids, result: ToolResult): Fields => {
  const template = templates["tool-result"]
  const recorded = fieldsOf(firstContent(template))

  return {
    ...withMessage(template, { content: [{ ...recorded, tool_use_id: result.toolUseId, content: result.content }] }),
    session_id: ids.session,
    uuid: ids.uuid,
    timestamp: ids.at,
    tool_use_result: result.content
  }
}

export const finished = (templates: Templates, ids: Ids, text: string, turns: number, failed: boolean): Fields => ({
  ...templates.result,
  session_id: ids.session,
  uuid: ids.uuid,
  result: text,
  num_turns: turns,
  is_error: failed,
  subtype: failed ? "error_during_execution" : "success"
})

const fileLine = (template: Fields, ids: Ids): Fields => ({
  ...template,
  sessionId: ids.session,
  uuid: ids.uuid,
  parentUuid: ids.parent,
  timestamp: ids.at,
  cwd: ids.cwd
})

export const fileUser = (templates: Templates, ids: Ids, text: string): Fields =>
  fileLine(withMessage(templates["file-user"], { content: text }), ids)

export const fileAssistant = (templates: Templates, ids: Ids, block: Block, messageId: string): Fields => {
  const template = templates[fileAssistantKind(block)]

  return fileLine(withMessage(template, { id: messageId, content: [blockFrom(template, block)] }), ids)
}

export const fileToolResult = (templates: Templates, ids: Ids, result: ToolResult): Fields => {
  const template = templates["file-tool-result"]
  const recorded = fieldsOf(firstContent(template))

  return fileLine(
    withMessage(template, { content: [{ ...recorded, tool_use_id: result.toolUseId, content: result.content }] }),
    ids
  )
}

const JsonSchemaProperty = Schema.Struct({ type: Schema.optionalKey(Schema.String) })

export const ToolSchema = Schema.Struct({
  name: Schema.String,
  inputSchema: Schema.Struct({
    properties: Schema.optionalKey(Schema.Record(Schema.String, JsonSchemaProperty)),
    required: Schema.optionalKey(Schema.Array(Schema.String)),
    additionalProperties: Schema.optionalKey(Schema.Unknown)
  })
})

export type ToolSchema = typeof ToolSchema.Type

const hasType = (type: string | undefined, value: unknown): boolean => {
  if (type === undefined) return true

  if (type === "string") return Predicate.isString(value)

  if (type === "number" || type === "integer") return Predicate.isNumber(value)

  if (type === "boolean") return Predicate.isBoolean(value)

  if (type === "array") return Array.isArray(value)

  if (type === "object") return Predicate.isObject(value) && !Array.isArray(value)

  return true
}

export const problemsWith = (tool: ToolSchema, input: Fields): ReadonlyArray<string> => {
  const properties = tool.inputSchema.properties ?? {}
  const missing = (tool.inputSchema.required ?? []).filter((key) => !(key in input))

  const unknown =
    tool.inputSchema.additionalProperties === false ? Object.keys(input).filter((key) => !(key in properties)) : []

  const mistyped = Object.entries(input).filter(([key, value]) => !hasType(properties[key]?.type, value))

  return [
    ...missing.map((key) => `${tool.name} needs ${key}`),
    ...unknown.map((key) => `${tool.name} takes no ${key}`),
    ...mistyped.map(([key]) => `${tool.name}'s ${key} should be a ${properties[key]?.type ?? "value"}`)
  ]
}

export const turnFor = (script: Script, prompt: string): Option.Option<Turn> =>
  Option.fromNullishOr(script.turns.find((turn) => prompt.includes(turn.when)))

const kindName = (value: unknown): string => {
  if (value === null) return "null"

  if (Array.isArray(value)) return "array"

  return typeof value
}

const isPlain = (value: unknown): value is Fields => Predicate.isObject(value) && !Array.isArray(value)

const objectMisfits = (recorded: Fields, made: Fields, where: string): ReadonlyArray<string> => {
  const recordedKeys = Object.keys(recorded)

  if (recordedKeys.length === 0) return []
  const missing = recordedKeys.filter((key) => !(key in made)).map((key) => `${where}.${key} is missing`)

  const extra = Object.keys(made)
    .filter((key) => !(key in recorded))
    .map((key) => `${where}.${key} is not in Claude's`)

  const inner = recordedKeys
    .filter((key) => key in made)
    .flatMap((key) => misfits(recorded[key], made[key], `${where}.${key}`))

  return [...missing, ...extra, ...inner]
}

const arrayMisfits = (
  recorded: ReadonlyArray<unknown>,
  made: ReadonlyArray<unknown>,
  where: string
): ReadonlyArray<string> => {
  if (recorded.length === 0) return []

  return made.flatMap((element, index) => misfits(recorded[0], element, `${where}[${index}]`))
}

export const misfits = (recorded: unknown, made: unknown, where = "$"): ReadonlyArray<string> => {
  if (kindName(recorded) !== kindName(made))
    return [`${where} is a ${kindName(made)}, Claude's is a ${kindName(recorded)}`]

  if (Array.isArray(recorded) && Array.isArray(made)) return arrayMisfits(recorded, made, where)

  if (isPlain(recorded) && isPlain(made)) return objectMisfits(recorded, made, where)

  return []
}
