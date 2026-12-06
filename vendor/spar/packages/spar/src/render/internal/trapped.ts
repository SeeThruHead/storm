import { Effect, Option, Stream, SubscriptionRef } from "effect"
import type { Scope } from "effect"
import * as Dom from "./dom.ts"
import { HandleTypeId } from "./handle.ts"
import type { Handle } from "./handle.ts"
import type { Reactive } from "./reactive.ts"

export const wrapping = (node: Dom.Host): Effect.Effect<void, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.sync(() => Dom.listen(node, "keydown", (event) => Dom.keepTabInside(node, event))),
    (stop) => Effect.sync(stop),
  )

export const holdingIn = (node: Dom.Host): Effect.Effect<void, never, Scope.Scope> =>
  Effect.andThen(
    wrapping(node),
    Effect.sync(() => Dom.focusFirst(node)),
  )

const holding = (node: Dom.Host): Stream.Stream<never> =>
  Stream.callback<never>(() => holdingIn(node))

const nodes = (self: Handle): Stream.Stream<Option.Option<Dom.Host>> =>
  SubscriptionRef.changes(self[HandleTypeId])

const fromNow = (active: Reactive<boolean>): Stream.Stream<boolean> =>
  Stream.changes(Stream.concat(Stream.fromEffect(active.get), active.changes))

export const trapped = (
  self: Handle,
  active: Reactive<boolean>,
): Effect.Effect<void, never, Scope.Scope> =>
  Effect.asVoid(
    Effect.forkScoped(
      Stream.runDrain(
        Stream.zipLatest(nodes(self), fromNow(active)).pipe(
          Stream.switchMap(([node, on]) =>
            Option.match(
              Option.filter(node, () => on),
              {
                onNone: () => Stream.empty,
                onSome: holding,
              },
            ),
          ),
        ),
      ),
      { startImmediately: true },
    ),
  )
