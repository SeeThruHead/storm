import { Identified } from "@storm/framework/Identity.ts"
import * as Action from "@storm/framework/Action.ts"
import { EntryId, NodeName, SessionId } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import {
  AgentNotFound,
  AnswerRefused,
  SecretRefused,
  SessionNotFound,
  SessionSummary,
  Status,
  TranscriptEntry
} from "./Session.ts"

export const ListAgents = Action.query("ListAgents", {
  description:
    "Every running agent with its state (starting, working, churning, asleep, unreachable), a note, and since when.",
  payload: Schema.Void,
  success: Schema.Array(Status),
  error: Schema.Never
})

export const WatchStatuses = Action.stream("WatchStatuses", {
  description: "Each agent's status now, then each change as it happens, including agents that start later.",
  payload: Schema.Void,
  success: Status,
  error: Schema.Never
})

export const ListSessions = Action.query("ListSessions", {
  description:
    "An agent's sessions, newest first: harness, machine, title, the prompt, the outcome and how many turns.",
  payload: Schema.Struct({ agent: NodeName }),
  success: Schema.Array(SessionSummary),
  error: AgentNotFound
})

export const WatchTranscript = Action.stream("WatchTranscript", {
  description: "A session's transcript so far, then each new turn or tool call as it lands.",
  payload: Schema.Struct({ session: SessionId }),
  success: TranscriptEntry,
  error: SessionNotFound
})

export const AnswerQuestion = Action.command("AnswerQuestion", {
  description:
    "Answer a question an agent asked in its session. The answer goes back to the agent as its ask's result.",
  payload: Schema.Struct({ session: SessionId, question: EntryId, answer: Schema.NonEmptyString }),
  success: Schema.Void,
  error: AnswerRefused
})

export const StoreSecret = Action.command("StoreSecret", {
  description:
    "Store a secret an agent asked for. The value goes to the vault only; the transcript records that it was stored, never the value.",
  payload: Schema.Struct({ session: SessionId, request: EntryId, value: Schema.Redacted(Schema.NonEmptyString) }),
  success: Schema.Void,
  error: SecretRefused
})

export const SessionsActions = Action.group(
  ListAgents,
  WatchStatuses,
  ListSessions,
  WatchTranscript,
  AnswerQuestion,
  StoreSecret
).middleware(Identified)
