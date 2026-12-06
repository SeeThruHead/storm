import * as Figures from "@storm/framework/Figures.ts"
import type { Figure } from "@storm/framework/Figures.ts"
import { Effect, Option, Stream } from "effect"

const nextFrame = Effect.callback<number>((resume) => {
  const frame = requestAnimationFrame((at) => resume(Effect.succeed(at)))

  return Effect.sync(() => cancelAnimationFrame(frame))
})

const gaps = Stream.fromEffectRepeat(nextFrame).pipe(
  Stream.mapAccum(
    (): Option.Option<number> => Option.none(),
    (last: Option.Option<number>, at: number) =>
      [Option.some(at), Option.toArray(Option.map(last, (before) => at - before))] as const
  )
)

export const sampleEvery = 60

export const frameFigures: Stream.Stream<ReadonlyArray<Figure>> = gaps.pipe(
  Stream.scan(
    () => Figures.empty,
    (window: Figures.Window, millis: number) =>
      Figures.step(window, { kind: "frame", name: "screen", millis: Math.max(0, millis) })
  ),
  Stream.grouped(sampleEvery),
  Stream.flatMap((windows) => Stream.fromIterable(windows.slice(-1))),
  Stream.map(Figures.figures)
)
