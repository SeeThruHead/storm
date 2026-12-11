import type { InputWriter } from "@storm/kernel/Ids.ts"
import { Bytes, Effect, Predicate, Queue, Stream } from "effect"
import type { Schedule } from "effect"
import { InputSeq } from "./Terminal.ts"
import type { InputOrder, InputOutOfOrder, TerminalExited, TerminalNotFound } from "./Terminal.ts"

type Refused = TerminalNotFound | TerminalExited | InputOutOfOrder

const refusals: ReadonlyArray<Refused["_tag"]> = ["TerminalNotFound", "TerminalExited", "InputOutOfOrder"]

export type Typing<E extends { readonly _tag: string }, Out> = {
  readonly writer: InputWriter
  readonly typed: Stream.Stream<Uint8Array>
  readonly write: (bytes: Uint8Array, order: InputOrder) => Effect.Effect<void, E | Refused>
  readonly retrying: Schedule.Schedule<Out, E | Refused>
}

export const sentInOrder = Effect.fn("Typing.sentInOrder")(function* <E extends { readonly _tag: string }, Out>(
  typing: Typing<E, Out>
) {
  const waiting = yield* Queue.unbounded<Uint8Array>()
  yield* typing.typed.pipe(
    Stream.runForEach((bytes) => Queue.offer(waiting, bytes)),
    Effect.forkScoped
  )

  const delivered = (
    bytes: Uint8Array,
    seq: InputSeq
  ): Effect.Effect<InputSeq, E | TerminalNotFound | TerminalExited> =>
    typing.write(bytes, { writer: typing.writer, seq }).pipe(
      Effect.retry({
        schedule: typing.retrying,
        while: (error) => !refusals.some((tag) => Predicate.isTagged(error, tag))
      }),
      Effect.as(InputSeq.make(seq + 1)),
      Effect.catchIf(
        (error): error is InputOutOfOrder => Predicate.isTagged(error, "InputOutOfOrder"),
        (gap) => delivered(bytes, gap.expected)
      )
    )

  const sending = (seq: InputSeq): Effect.Effect<never, E | TerminalNotFound | TerminalExited> =>
    Queue.takeAll(waiting).pipe(
      Effect.flatMap((chunks) => delivered(Bytes.concat(chunks), seq)),
      Effect.flatMap(sending)
    )

  return yield* sending(InputSeq.make(0))
})
