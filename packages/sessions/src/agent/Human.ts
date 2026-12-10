import type { NodeName } from "@storm/kernel/Ids.ts"
import { Context, Effect, Layer } from "effect"
import { Asks, unanswered } from "./Asks.ts"
import type { SecretName } from "./Asks.ts"

export class Human extends Context.Service<
  Human,
  {
    readonly ask: (from: NodeName, question: string, options: ReadonlyArray<string>) => Effect.Effect<string>
    readonly askSecret: (from: NodeName, name: SecretName, reason: string) => Effect.Effect<string>
  }
>()("@storm/sessions/agent/Human") {
  static readonly asks = Layer.effect(
    Human,
    Effect.map(Effect.service(Asks), (asks) => Human.of({ ask: asks.ask, askSecret: asks.askSecret }))
  )

  static readonly unanswered = Layer.provideMerge(Human.asks, unanswered)
}
