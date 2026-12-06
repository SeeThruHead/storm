import type { NodeName, SessionId } from "@storm/kernel/Ids.ts"
import { Context } from "effect"
import type { Effect, Stream } from "effect"
import type { AgentNotFound, SessionNotFound, SessionSummary, Status, TranscriptEntry } from "./Session.ts"

export class Sessions extends Context.Service<
  Sessions,
  {
    readonly agents: Effect.Effect<ReadonlyArray<Status>>
    readonly statuses: Stream.Stream<Status>
    readonly sessions: (agent: NodeName) => Effect.Effect<ReadonlyArray<SessionSummary>, AgentNotFound>
    readonly transcript: (session: SessionId) => Stream.Stream<TranscriptEntry, SessionNotFound>
  }
>()("@storm/sessions/Sessions") {}
