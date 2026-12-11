import { assert, describe, it } from "@effect/vitest"
import { DateTime, Duration, Effect, Layer, Schema, Stream } from "effect"
import { TestClock } from "effect/testing"
import * as Action from "./Action.ts"
import * as Performance from "./Performance.ts"
import { PerformanceActions } from "./PerformanceActions.ts"
import { client, serve } from "./Server.testing.ts"

const delay = Duration.millis(300)

const Slow = Action.command("Slow", {
  description: "Answers after a delay.",
  payload: Schema.Void,
  success: Schema.Void,
  error: Schema.Never
})

const Ticks = Action.stream("Ticks", {
  description: "A short stream.",
  payload: Schema.Void,
  success: Schema.Finite,
  error: Schema.Never
})

const actions = Action.group(Slow, Ticks)

const measuredActions = actions.merge(PerformanceActions)

const handlers = actions.toLayer(
  Effect.succeed(
    actions.of({
      Slow: () => Effect.sleep(delay),
      Ticks: () => Stream.make(1, 2, 3)
    })
  )
)

const figuresAfter = Effect.gen(function* () {
  const api = yield* client(actions)
  yield* api.Slow()
  yield* api.Ticks().pipe(Stream.runDrain)
  const recorder = yield* Effect.service(Performance.Performance)

  return yield* recorder.figures
})

describe("Performance", () => {
  it.live("times every query and command at the server, so a slow handler shows in its RPC figure", () =>
    Effect.gen(function* () {
      const figures = yield* figuresAfter.pipe(
        Effect.provide(serve(actions, handlers).pipe(Layer.provideMerge(Performance.layer)))
      )

      const slow = figures.find((figure) => figure.kind === "rpc" && figure.name === "Slow")

      assert.isTrue((slow?.p95 ?? 0) >= Duration.toMillis(delay))
      assert.isFalse(figures.some((figure) => figure.name === "Ticks"))
    })
  )

  it.live("records nothing when no recorder is provided, so code that measures needs no setup", () =>
    Effect.gen(function* () {
      const figures = yield* figuresAfter.pipe(Effect.provide(serve(actions, handlers)))

      assert.deepStrictEqual(figures, [])
    })
  )
})

describe("PerformanceSamples", () => {
  it.live("gives back each sample the server measured, so timings can be pooled across Storms", () =>
    Effect.gen(function* () {
      const page = yield* Effect.gen(function* () {
        const api = yield* client(measuredActions)

        yield* api.Slow()

        return yield* api.PerformanceSamples({ from: 0 })
      }).pipe(
        Effect.provide(
          serve(measuredActions, Layer.mergeAll(handlers, Performance.handlers)).pipe(
            Layer.provideMerge(Performance.layer)
          )
        )
      )

      assert.isTrue(page.samples.some((sample) => sample.name === "Slow" && sample.millis >= Duration.toMillis(delay)))
    })
  )
})

describe("hops in flight", () => {
  it.effect("a hop that hasn't arrived counts at its time so far, so slowness adds evidence instead of hiding it", () =>
    Effect.gen(function* () {
      const recorder = yield* Effect.service(Performance.Performance)
      const sentAt = yield* DateTime.now
      yield* Performance.departed("hop", "storm-window to storm-pm", "slow", sentAt)
      yield* Performance.departed("hop", "storm-window to storm-pm", "quick", sentAt)
      yield* TestClock.adjust(Duration.millis(2000))
      yield* Performance.arrived("hop", "storm-window to storm-pm", "quick", sentAt)
      yield* TestClock.adjust(Duration.millis(500))

      const page = yield* recorder.samplesFrom(0)

      assert.deepStrictEqual(page.samples, [{ kind: "hop", name: "storm-window to storm-pm", millis: 2000 }])
      assert.deepStrictEqual(page.inFlight, [{ kind: "hop", name: "storm-window to storm-pm", millis: 2500 }])
    }).pipe(Effect.provide(Performance.layer))
  )

  it.effect("a hop given up on is not in flight", () =>
    Effect.gen(function* () {
      const recorder = yield* Effect.service(Performance.Performance)
      const sentAt = yield* DateTime.now
      yield* Performance.departed("hop", "storm-window to storm-pm", "parked", sentAt)
      yield* Performance.abandoned("parked")

      const page = yield* recorder.samplesFrom(0)

      assert.deepStrictEqual(page.inFlight, [])
    }).pipe(Effect.provide(Performance.layer))
  )
})
