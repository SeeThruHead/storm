import { Effect, Option, Stream, SubscriptionRef } from "effect"
import type { Scope } from "effect"
import { report } from "./crash.ts"
import type { Host } from "./dom.ts"
import { HandleTypeId, onThePage } from "./handle.ts"
import type { Handle } from "./handle.ts"

const whileThere = <R>(
  node: Host,
  run: (node: Host) => Effect.Effect<void, never, R>,
): Stream.Stream<never, never, Exclude<R, Scope.Scope>> =>
  Stream.unwrap(
    onThePage(node).pipe(
      Effect.flatMap(run),
      Effect.catchDefect((defect) => report(defect)),
      Effect.as(Stream.never),
    ),
  )

export const hosted = <R>(
  handle: Handle,
  run: (node: Host) => Effect.Effect<void, never, R>,
): Effect.Effect<void, never, Exclude<R, Scope.Scope>> =>
  SubscriptionRef.changes(handle[HandleTypeId]).pipe(
    Stream.switchMap(
      Option.match({ onNone: () => Stream.empty, onSome: (node) => whileThere(node, run) }),
    ),
    Stream.runDrain,
  )
