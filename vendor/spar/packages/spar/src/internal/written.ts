import { Effect, Option } from "effect"
import type { Schema } from "effect"
import type { Kept, Trace } from "./uiTree.ts"

export const restoredFromStorage = "restored from storage"

export const fromAnotherTab = "another tab"

export const replacingWholeState: ReadonlyArray<string> = [restoredFromStorage, fromAnotherTab]

export const tracedBy: Effect.Effect<Trace> = Effect.map(
  Effect.option(Effect.currentSpan),
  (span) =>
    Option.match(span, {
      onNone: () => ({ traceId: "", spanId: "" }),
      onSome: (current) => ({ traceId: current.traceId, spanId: current.spanId }),
    }),
)

const entryNoted = (seq: Option.Option<number>): Effect.Effect<void> =>
  Effect.forEach(
    Option.toArray(seq),
    (at) => Effect.annotateCurrentSpan("spar.entry", String(at)),
    {
      discard: true,
    },
  )

export const writeWith = <A>(
  kept: Kept<A>,
  name: string,
  change: (now: A) => Option.Option<A>,
  payload?: Schema.Json,
): Effect.Effect<boolean> =>
  Effect.flatMap(tracedBy, (trace) =>
    Effect.flatMap(
      Effect.sync(() =>
        Option.map(change(kept.current()), (value) =>
          kept.writtenAs(name, value, payload === undefined ? trace : { ...trace, payload }),
        ),
      ),
      (landed) => Effect.as(entryNoted(Option.flatten(landed)), Option.isSome(landed)),
    ),
  )

export const writeTo = <A>(
  kept: Kept<A>,
  name: string,
  next: A,
  payload?: Schema.Json,
): Effect.Effect<void> => Effect.asVoid(writeWith(kept, name, () => Option.some(next), payload))
