import { Context, Effect, Function, Scope } from "effect"
import type { Schema } from "effect"
import type { UiWrite } from "./render/build/action.ts"
import { Backing, backedBy, map } from "./render/build/reactive.ts"
import type { Backed, Derived, Reactive } from "./render/build/reactive.ts"
import { uiWrite } from "./internal/uiWrite.ts"
import * as Internal from "./internal/uiTree.ts"
import { ViewScope, pathOf } from "./render/build/place.ts"

export { Snapshot } from "./internal/uiTree.ts"
export type { Path } from "./internal/uiTree.ts"

export type UiState<A> = Backed<A, Internal.Kept<A>>

export type Write = UiWrite

export const make = <A, Encoded>(
  name: string,
  schema: Schema.Codec<A, Encoded>,
  initial: NoInfer<A>,
): Effect.Effect<UiState<A>, never, ViewScope> =>
  Effect.flatMap(Effect.context<ViewScope>(), (context) => {
    const mounted = Context.get(context, ViewScope)
    const tree = Context.get(context, Internal.UiTree)
    const { place, fresh } = tree.enter(mounted, () => pathOf(mounted))
    const held = Effect.sync(() =>
      backedBy<A, Internal.Kept<A>>(tree.hold(place, name, schema, initial)),
    )
    if (!fresh) return held

    return Effect.andThen(
      Scope.addFinalizer(
        mounted.scope,
        Effect.sync(() => tree.leave(place)),
      ),
      held,
    )
  })

const valueOf = <A>(self: Reactive<A>): Derived<A> => map(self, Function.identity)

export { valueOf as value }

export const set: {
  <A>(value: A): (self: UiState<A>) => Write
  <A>(self: UiState<A>, value: A): Write
} = Function.dual(2, <A>(self: UiState<A>, value: A): Write => uiWrite(self, () => value))

export const update: {
  <A>(f: (value: A) => A): (self: UiState<A>) => Write
  <A>(self: UiState<A>, f: (value: A) => A): Write
} = Function.dual(2, <A>(self: UiState<A>, f: (value: A) => A): Write =>
  uiWrite(self, () => f(self[Backing].read())),
)
