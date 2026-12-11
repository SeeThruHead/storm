import type { Actor } from "@storm/kernel/Actor.ts"
import type { EntryId, NodeName, SessionId } from "@storm/kernel/Ids.ts"
import { Context } from "effect"
import type { Effect, Redacted, Stream } from "effect"
import type {
  AgentNotFound,
  AnswerRefused,
  SecretRefused,
  SessionNotFound,
  SessionSummary,
  Status,
  TranscriptEntry
} from "./Session.ts"

export class Sessions extends Context.Service<
  Sessions,
  {
    readonly agents: Effect.Effect<ReadonlyArray<Status>>
    readonly statuses: Stream.Stream<Status>
    readonly sessions: (agent: NodeName) => Effect.Effect<ReadonlyArray<SessionSummary>, AgentNotFound>
    readonly transcript: (session: SessionId) => Stream.Stream<TranscriptEntry, SessionNotFound>
    readonly transcriptBatches: (session: SessionId) => Stream.Stream<ReadonlyArray<TranscriptEntry>, SessionNotFound>
    readonly answer: (
      session: SessionId,
      question: EntryId,
      answer: string,
      by: Actor
    ) => Effect.Effect<void, AnswerRefused>
    readonly storeSecret: (
      session: SessionId,
      request: EntryId,
      value: Redacted.Redacted,
      by: Actor
    ) => Effect.Effect<void, SecretRefused>
  }
>()("@storm/sessions/Sessions") {}
