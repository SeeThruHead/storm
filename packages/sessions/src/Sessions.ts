import type { NodeName, SessionId } from "@storm/kernel/Ids.ts"
import { Context } from "effect"
import type { Effect, Stream } from "effect"
import type {
  AgentNotFound,
  SessionNotFound,
  SessionSummary,
  Status,
  TerminalSize,
  TranscriptEntry
} from "./Session.ts"

export class Sessions extends Context.Service<
  Sessions,
  {
    readonly agents: Effect.Effect<ReadonlyArray<Status>>
    readonly statuses: Stream.Stream<Status>
    readonly sessions: (agent: NodeName) => Effect.Effect<ReadonlyArray<SessionSummary>, AgentNotFound>
    readonly transcript: (session: SessionId) => Stream.Stream<TranscriptEntry, SessionNotFound>
    readonly attach: (session: SessionId, size: TerminalSize) => Stream.Stream<Uint8Array, SessionNotFound>
    readonly input: (session: SessionId, bytes: Uint8Array) => Effect.Effect<void, SessionNotFound>
    readonly resize: (session: SessionId, size: TerminalSize) => Effect.Effect<void, SessionNotFound>
  }
>()("@storm/sessions/Sessions") {}
