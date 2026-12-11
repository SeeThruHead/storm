import { Context, Schema } from "effect"
import type { Effect, Scope, Stream } from "effect"

export const ScreenSize = Schema.Struct({
  cols: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  rows: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))
})

export type ScreenSize = typeof ScreenSize.Type

export type Screen = {
  readonly write: (bytes: Uint8Array) => Effect.Effect<void>
  readonly typed: Stream.Stream<Uint8Array>
  readonly sizes: Stream.Stream<ScreenSize>
  readonly focus: Effect.Effect<void>
}

export class Screens extends Context.Service<
  Screens,
  { readonly open: (host: HTMLElement) => Effect.Effect<Screen, never, Scope.Scope> }
>()("@storm/terminal/Screens") {}
