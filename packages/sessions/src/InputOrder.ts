import type { InputWriter, TerminalId } from "@storm/kernel/Ids.ts"
import { Effect, HashMap, Option, SynchronizedRef } from "effect"
import { InputOutOfOrder, InputSeq } from "./Terminal.ts"
import type { InputOrder } from "./Terminal.ts"

export type Verdict =
  | { readonly _tag: "Apply" }
  | { readonly _tag: "Duplicate" }
  | { readonly _tag: "Gap"; readonly expected: InputSeq }

export type Expected = HashMap.HashMap<InputWriter, InputSeq>

export const nobodyYet: Expected = HashMap.empty()

export const verdict = (next: Option.Option<InputSeq>, seq: InputSeq): Verdict => {
  if (Option.isNone(next)) return { _tag: "Apply" }
  if (seq === next.value) return { _tag: "Apply" }
  if (seq < next.value) return { _tag: "Duplicate" }
  return { _tag: "Gap", expected: next.value }
}

export const judged = (expected: Expected, order: InputOrder): readonly [Verdict, Expected] => {
  const found = verdict(HashMap.get(expected, order.writer), order.seq)

  return found._tag === "Apply"
    ? [found, HashMap.set(expected, order.writer, InputSeq.make(order.seq + 1))]
    : [found, expected]
}

const refused = (terminal: TerminalId, expected: InputSeq) =>
  new InputOutOfOrder({
    terminal,
    expected,
    message: `Terminal ${terminal} expected input chunk ${expected} next.`
  })

export const appliedInOrder = <E, R>(
  expected: SynchronizedRef.SynchronizedRef<Expected>,
  terminal: TerminalId,
  order: InputOrder,
  write: Effect.Effect<void, E, R>
): Effect.Effect<void, E | InputOutOfOrder, R> => {
  const step = (now: Expected): Effect.Effect<readonly [Verdict, Expected], E, R> => {
    const [found, after] = judged(now, order)

    return found._tag === "Apply" ? Effect.as(write, [found, after] as const) : Effect.succeed([found, now] as const)
  }

  return SynchronizedRef.modifyEffect(expected, step).pipe(
    Effect.flatMap((found) => (found._tag === "Gap" ? Effect.fail(refused(terminal, found.expected)) : Effect.void))
  )
}
