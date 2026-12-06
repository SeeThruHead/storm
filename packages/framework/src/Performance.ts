import { Clock, Context, DateTime, Duration, Effect, Layer, Ref, Schedule, Stream } from "effect"
import { RpcMiddleware } from "effect/rpc"
import type { Rpc } from "effect/rpc"
import * as Action from "./Action.ts"
import * as Figures from "./Figures.ts"
import { PerformanceActions } from "./PerformanceActions.ts"
import type { Figure, MeasureKind, Sample, SamplesPage } from "./Figures.ts"

export type Recorder = {
  readonly record: (sample: Sample) => Effect.Effect<void>
  readonly figures: Effect.Effect<ReadonlyArray<Figure>>
  readonly samplesFrom: (from: number) => Effect.Effect<SamplesPage>
}

const unrecorded: Recorder = {
  record: () => Effect.void,
  figures: Effect.succeed([]),
  samplesFrom: () => Effect.succeed(Figures.samplesFrom(Figures.emptyLog, 0))
}

type Measured = { readonly window: Figures.Window; readonly log: Figures.Log }

const measuredWith = (now: Measured, sample: Sample): Measured => ({
  window: Figures.step(now.window, sample),
  log: Figures.logged(now.log, sample)
})

export const Performance = Context.Reference<Recorder>("@storm/framework/Performance", {
  defaultValue: () => unrecorded
})

export const layer = Layer.effect(
  Performance,
  Effect.gen(function* () {
    const measured = yield* Ref.make<Measured>({ window: Figures.empty, log: Figures.emptyLog })

    return {
      record: (sample: Sample) => Ref.update(measured, (now) => measuredWith(now, sample)),
      figures: Effect.map(Ref.get(measured), (now) => Figures.figures(now.window)),
      samplesFrom: (from: number) => Effect.map(Ref.get(measured), (now) => Figures.samplesFrom(now.log, from))
    }
  })
)

export const record = (sample: Sample) =>
  Effect.flatMap(Effect.service(Performance), (recorder) => recorder.record(sample))

export const since = (kind: MeasureKind, name: string, at: DateTime.Utc) =>
  Effect.flatMap(DateTime.now, (now) =>
    record({ kind, name, millis: Math.max(0, Duration.toMillis(DateTime.distance(at, now))) })
  )

export const timed =
  (kind: MeasureKind, name: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.flatMap(Clock.currentTimeMillis, (started) =>
      Effect.ensuring(
        effect,
        Effect.flatMap(Clock.currentTimeMillis, (ended) => record({ kind, name, millis: Math.max(0, ended - started) }))
      )
    )

export class Timed extends RpcMiddleware.Service<Timed>()("@storm/framework/Timed") {}

const isUnary = (rpc: Rpc.AnyWithProps): boolean => Context.get(rpc.annotations, Action.Kind) !== "stream"

export const timedLayer = Layer.succeed(Timed, (handled, { rpc }) =>
  isUnary(rpc) ? timed("rpc", rpc._tag)(handled) : handled
)

export const refresh = Duration.seconds(1)

export const handlers = PerformanceActions.toLayer(
  Effect.succeed(
    PerformanceActions.of({
      WatchPerformance: () =>
        Stream.fromEffectSchedule(
          Effect.flatMap(Effect.service(Performance), (recorder) => recorder.figures),
          Schedule.spaced(refresh)
        ),
      PerformanceSamples: ({ from }) =>
        Effect.flatMap(Effect.service(Performance), (recorder) => recorder.samplesFrom(from))
    })
  )
)
