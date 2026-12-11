import { Array as Arr, Predicate } from "effect"

export type Places = {
  readonly home: string
  readonly workdir: string
}

const uuidPattern = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

const prefixedIdPattern = /\b(toolu|msg|req|srvtoolu)_[A-Za-z0-9]{8,}/g

const emailPattern = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g

const secretPattern = /\b(sk-[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/g

export const placeholderPattern = /^00000000-0000-4000-8000-[0-9]{12}$/

const placeholder = (index: number) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`

const firstSeen = (text: string, pattern: RegExp): ReadonlyArray<string> => Arr.dedupe(text.match(pattern) ?? [])

const numbered = (found: ReadonlyArray<string>, name: (index: number, value: string) => string) =>
  new Map(found.map((value, index) => [value, name(index, value)]))

const replacedWith = (text: string, pattern: RegExp, names: ReadonlyMap<string, string>) =>
  text.replace(pattern, (value) => names.get(value) ?? value)

const prefixOf = (value: string) => value.slice(0, value.indexOf("_"))

export const scrubbed = (text: string, places: Places): string => {
  const placed = text.replaceAll(places.workdir, "/work").replaceAll(places.home, "/home/user")
  const uuids = numbered(firstSeen(placed, uuidPattern), (index) => placeholder(index))

  const ids = numbered(
    firstSeen(placed, prefixedIdPattern),
    (index, value) => `${prefixOf(value)}_scrubbed${index + 1}`
  )

  return replacedWith(replacedWith(placed, uuidPattern, uuids), prefixedIdPattern, ids)
    .replace(emailPattern, "user@example.invalid")
    .replace(secretPattern, "[secret]")
}

export type Leak = { readonly kind: "email" | "uuid" | "secret"; readonly value: string }

const leaksOf = (text: string, pattern: RegExp, kind: Leak["kind"]): ReadonlyArray<Leak> =>
  (text.match(pattern) ?? []).map((value) => ({ kind, value }))

export const leaks = (text: string): ReadonlyArray<Leak> => [
  ...leaksOf(text, emailPattern, "email").filter((leak) => leak.value !== "user@example.invalid"),
  ...leaksOf(text, uuidPattern, "uuid").filter((leak) => !placeholderPattern.test(leak.value)),
  ...leaksOf(text, secretPattern, "secret")
]

const keptKeys: ReadonlySet<string> = new Set([
  "_meta",
  "arguments",
  "caller",
  "claude_code_version",
  "claudecode/toolUseId",
  "content",
  "sessionId",
  "systemPrompt",
  "version",
  "cwd",
  "flush",
  "id",
  "input",
  "isSidechain",
  "is_error",
  "jsonrpc",
  "kind",
  "mcp_response",
  "message",
  "method",
  "model",
  "name",
  "num_turns",
  "params",
  "parentUuid",
  "parent_tool_use_id",
  "permissionMode",
  "progressToken",
  "protocolVersion",
  "request",
  "request_id",
  "response",
  "result",
  "role",
  "server_name",
  "session_id",
  "stop_reason",
  "subtype",
  "text",
  "timestamp",
  "tool_use_id",
  "tool_use_result",
  "type",
  "uuid"
])

const keptWhole: ReadonlySet<string> = new Set(["sdkMcpServerManifests", "sdkMcpServers"])

const keptValue = (key: string, value: unknown): unknown => {
  if (keptWhole.has(key)) return value

  if (keptKeys.has(key)) return redacted(value)

  return emptied(value)
}

const emptied = (value: unknown): unknown => {
  if (Array.isArray(value)) return []

  if (Predicate.isObject(value)) return {}

  if (Predicate.isString(value)) return ""

  if (Predicate.isNumber(value)) return 0

  if (Predicate.isBoolean(value)) return false

  return value
}

export const redacted = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(redacted)

  if (!Predicate.isObject(value)) return value

  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, keptValue(key, inner)]))
}

const readKinds: ReadonlySet<unknown> = new Set(["user", "assistant"])

export const isReadLine = (line: unknown) => Predicate.hasProperty(line, "type") && readKinds.has(line.type)
