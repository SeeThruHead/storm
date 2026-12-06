import type { NodeName } from "@storm/kernel/Ids.ts"
import type { AgentState } from "@storm/sessions/Session.ts"
import { Context, DateTime, Effect, Layer, Stream, SubscriptionRef } from "effect"

export type Now = {
  readonly state: AgentState
  readonly note: string
  readonly since: DateTime.Utc
}

export type Board = Readonly<Record<NodeName, Now>>

export class AgentStates extends Context.Service<
  AgentStates,
  {
    readonly set: (agent: NodeName, state: AgentState, note: string) => Effect.Effect<void>
    readonly board: Effect.Effect<Board>
    readonly changes: Stream.Stream<Board>
  }
>()("storm/AgentStates") {}

export const waiting = "Waiting for a message"

export const reading = (from: NodeName): string => `Reading a message from ${from}`

export const layer = Layer.effect(
  AgentStates,
  Effect.gen(function* () {
    const board = yield* SubscriptionRef.make<Board>({})

    const set = Effect.fn("AgentStates.set")(function* (agent: NodeName, state: AgentState, note: string) {
      const since = yield* DateTime.now

      yield* SubscriptionRef.update(board, (all) => ({ ...all, [agent]: { state, note, since } }))
    })

    return AgentStates.of({
      set,
      board: SubscriptionRef.get(board),
      changes: SubscriptionRef.changes(board)
    })
  })
)
