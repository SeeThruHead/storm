import { EntryId, MachineName, MessageId, NodeName, SessionId } from "@storm/kernel/Ids.ts"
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
  summary: Schema.NonEmptyString,
  message: Schema.optionalKey(MessageId)
})

export const Question = Schema.TaggedStruct("Question", {
  ...entry,
  question: Schema.NonEmptyString,
  options: Schema.Array(Schema.NonEmptyString)
})

export const Answered = Schema.TaggedStruct("Answered", {
  ...entry,
  question: EntryId,
  answer: Schema.NonEmptyString,
  letter: Schema.optionalKey(MessageId)
})

export const SecretAsked = Schema.TaggedStruct("SecretAsked", {
  ...entry,
  name: Schema.NonEmptyString,
  reason: Schema.NonEmptyString,
  path: Schema.NonEmptyString
})

export const SecretStored = Schema.TaggedStruct("SecretStored", { ...entry, request: EntryId })
export const AskExpired = Schema.TaggedStruct("AskExpired", { ...entry, ask: EntryId })

export const Image = Schema.TaggedStruct("Image", {
  ...entry,
  caption: Schema.NonEmptyString,
  src: Schema.NonEmptyString
})

export const TranscriptEntry = Schema.Union([
  UserTurn,
  AgentTurn,
  ToolCall,
  Question,
  Answered,
  SecretAsked,
  SecretStored,
  Image,
  AskExpired
]).pipe(Schema.toTaggedUnion("_tag"))

export type TranscriptEntry = typeof TranscriptEntry.Type

export class AgentNotFound extends Schema.TaggedError<AgentNotFound, { readonly brand: unique symbol }>()(
  "AgentNotFound",
  { agent: NodeName, message: Schema.String }
) {}

export class SessionNotFound extends Schema.TaggedError<SessionNotFound, { readonly brand: unique symbol }>()(
  "SessionNotFound",
  { session: SessionId, message: Schema.String }
) {}

export const isRunning = (status: Status): boolean => status.state !== "asleep" && status.state !== "unreachable"

export class NoSuchQuestion extends Schema.TaggedError<NoSuchQuestion, { readonly brand: unique symbol }>()(
  "NoSuchQuestion",
  { session: SessionId, question: EntryId, message: Schema.String }
) {}

export class NoSuchRequest extends Schema.TaggedError<NoSuchRequest, { readonly brand: unique symbol }>()(
  "NoSuchRequest",
  { session: SessionId, request: EntryId, message: Schema.String }
) {}

export class AlreadyAnswered extends Schema.TaggedError<AlreadyAnswered, { readonly brand: unique symbol }>()(
  "AlreadyAnswered",
  { session: SessionId, entry: EntryId, message: Schema.String }
) {}

export class NotWiredToWindow extends Schema.TaggedError<NotWiredToWindow, { readonly brand: unique symbol }>()(
  "NotWiredToWindow",
  { session: SessionId, agent: NodeName, message: Schema.String }
) {}

export const AnswerRefused = Schema.Union([SessionNotFound, NoSuchQuestion, AlreadyAnswered, NotWiredToWindow])

export type AnswerRefused = typeof AnswerRefused.Type

export const SecretRefused = Schema.Union([SessionNotFound, NoSuchRequest, AlreadyAnswered, NotWiredToWindow])

export type SecretRefused = typeof SecretRefused.Type
