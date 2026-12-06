import * as Action from "@storm/framework/Action.ts"
import { NodeName, SessionId } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import {
  AgentNotFound,
  Bytes,
  SessionNotFound,
  SessionSummary,
  Status,
  TerminalSize,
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

export const AttachTerminal = Action.stream("AttachTerminal", {
  description: "Attach to a session's terminal at a size: its scrollback, then every byte it writes.",
  payload: Schema.Struct({ session: SessionId, size: TerminalSize }),
  success: Bytes,
  error: SessionNotFound
})

export const SendInput = Action.command("SendInput", {
  description: "Type into a session's terminal.",
  payload: Schema.Struct({ session: SessionId, bytes: Bytes }),
  success: Schema.Void,
  error: SessionNotFound
})

export const ResizeTerminal = Action.command("ResizeTerminal", {
  description: "Resize a session's terminal.",
  payload: Schema.Struct({ session: SessionId, size: TerminalSize }),
  success: Schema.Void,
  error: SessionNotFound
})

export const SessionsActions = Action.group(
  ListAgents,
  WatchStatuses,
  ListSessions,
  WatchTranscript,
  AttachTerminal,
  SendInput,
  ResizeTerminal
)
