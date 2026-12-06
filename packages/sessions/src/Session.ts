import { EntryId, MachineName, NodeName, SessionId } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"

export const Harness = Schema.Literals(["claude", "codex", "pi"])
export type Harness = typeof Harness.Type

export const AgentState = Schema.Literals(["starting", "working", "churning", "asleep", "unreachable"])
export type AgentState = typeof AgentState.Type

export const Status = Schema.Struct({
  agent: NodeName,
  state: AgentState,
  note: Schema.String,
  since: Schema.DateTimeUtc,
  session: Schema.optionalKey(SessionId)
})
export type Status = typeof Status.Type

export const SessionSummary = Schema.Struct({
  id: SessionId,
  agent: NodeName,
  harness: Harness,
  machine: MachineName,
  startedAt: Schema.DateTimeUtc,
  title: Schema.NonEmptyString,
  prompt: Schema.NonEmptyString,
  outcome: Schema.String,
  turns: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
})
export type SessionSummary = typeof SessionSummary.Type

const entry = { id: EntryId, at: Schema.DateTimeUtc }

export const UserTurn = Schema.TaggedStruct("UserTurn", { ...entry, text: Schema.NonEmptyString })
export const AgentTurn = Schema.TaggedStruct("AgentTurn", { ...entry, text: Schema.NonEmptyString })
export const ToolCall = Schema.TaggedStruct("ToolCall", {
  ...entry,
  tool: Schema.NonEmptyString,
  summary: Schema.NonEmptyString
})

export const TranscriptEntry = Schema.Union([UserTurn, AgentTurn, ToolCall])
export type TranscriptEntry = typeof TranscriptEntry.Type

export const TerminalSize = Schema.Struct({
  cols: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  rows: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))
})
export type TerminalSize = typeof TerminalSize.Type

export const Bytes = Schema.Uint8ArrayFromBase64

export class AgentNotFound extends Schema.TaggedError<AgentNotFound, { readonly brand: unique symbol }>()(
  "AgentNotFound",
  { agent: NodeName, message: Schema.String }
) {}

export class SessionNotFound extends Schema.TaggedError<SessionNotFound, { readonly brand: unique symbol }>()(
  "SessionNotFound",
  { session: SessionId, message: Schema.String }
) {}

export const isRunning = (status: Status): boolean => status.state !== "asleep" && status.state !== "unreachable"
