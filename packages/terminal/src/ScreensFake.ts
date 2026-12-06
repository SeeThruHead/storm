import { Duration, Effect, Layer, Option, Queue, Stream } from "effect"
import { Screens } from "./Screen.ts"
import type { ScreenSize } from "./Screen.ts"

export type Opened = {
  readonly host: HTMLElement
  readonly output: Stream.Stream<string>
  readonly type: (text: string) => Effect.Effect<void>
  readonly resize: (size: ScreenSize) => Effect.Effect<void>
}

const decoder = new TextDecoder()
const encoder = new TextEncoder()

export const firstSize: ScreenSize = { cols: 80, rows: 24 }

const openOne = Effect.fnUntraced(function* (host: HTMLElement, opens: Queue.Queue<Opened>) {
  const written = yield* Queue.unbounded<Uint8Array>()
  const typed = yield* Queue.unbounded<Uint8Array>()
  const sizes = yield* Queue.unbounded<ScreenSize>()
  yield* Queue.offer(sizes, firstSize)

  yield* Queue.offer(opens, {
    host,
    output: Stream.fromQueue(written).pipe(Stream.map((bytes) => decoder.decode(bytes))),
    type: (text) => Effect.asVoid(Queue.offer(typed, encoder.encode(text))),
    resize: (size) => Effect.asVoid(Queue.offer(sizes, size))
  })

  return {
    write: (bytes: Uint8Array) => Effect.asVoid(Queue.offer(written, bytes)),
    typed: Stream.fromQueue(typed),
    sizes: Stream.fromQueue(sizes),
    focus: Effect.void
  }
})

export const shows = (opened: Opened, text: string): Effect.Effect<string> =>
  opened.output.pipe(
    Stream.scan(
      () => "",
      (shown: string, more: string) => shown + more
    ),
    Stream.takeUntil((shown) => shown.includes(text)),
    Stream.runLast,
    Effect.map(Option.getOrElse(() => "")),
    Effect.timeoutOrElse({ duration: Duration.seconds(5), orElse: () => Effect.succeed("") })
  )

export const make = Effect.gen(function* () {
  const opens = yield* Queue.unbounded<Opened>()

  return {
    next: Queue.take(opens),
    layer: Layer.succeed(Screens, Screens.of({ open: (host) => openOne(host, opens) }))
  }
})
