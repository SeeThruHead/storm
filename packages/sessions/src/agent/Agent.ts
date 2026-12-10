import { Context, Effect, Layer } from "effect"
import type { Scope } from "effect"
import * as AgentSession from "./AgentSession.ts"

type Started = ReturnType<typeof AgentSession.start>

export type Session = Effect.Success<Started>

export type Needs = Exclude<Effect.Services<Started>, Scope.Scope>

export class Agent extends Context.Service<
  Agent,
  {
    readonly start: (spec: AgentSession.AgentSpec) => Effect.Effect<Session, Effect.Error<Started>, Scope.Scope>
  }
>()("@storm/sessions/agent/Agent") {
  static readonly claudeCode = Layer.effect(
    Agent,
    Effect.map(Effect.context<Needs>(), (needs) =>
      Agent.of({ start: (spec) => AgentSession.start(spec).pipe(Effect.provide(needs)) })
    )
  )
}
