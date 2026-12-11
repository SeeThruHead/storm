import { DateTime, Effect, Layer, Schema, Stream } from "effect"
import { define } from "./Commands.ts"
import { bindingFor, bindings, needsOf, runPress } from "./Keys.ts"
import { Live } from "./Live.ts"
import { isSettled, settle, shownKey } from "./Presses.ts"
import type { Press } from "./Presses.ts"
import { StormApi } from "./StormApi.ts"

const refusalCheck = "1 second"

export const queuePress = Effect.fn("PressQueue.queuePress")(function* (key: string) {
  if (bindingFor(bindings, key) === undefined) return
  const live = yield* Live
  const at = yield* DateTime.now
  yield* live.commands.pressQueued({ key, at })
})

export const pressKey = define("key.press", Schema.Struct({ key: Schema.String }), ({ key }) => queuePress(key))

const guarded = (press: Press) =>
  runPress(bindings, press.key).pipe(
    Effect.catchCause((cause) => Effect.logWarning(`${shownKey(press.key)} failed`, cause))
  )

const settleQueue = Effect.gen(function* () {
  const live = yield* Live
  const state = yield* live.state.get
  const now = yield* DateTime.now
  const settled = settle(state.presses, state.arrived, needsOf(bindings), now)

  if (!isSettled(settled)) return
  yield* live.commands.pressesTaken({
    seqs: [...settled.run, ...settled.refused].map((press) => press.seq),
    refused: settled.refused.at(-1) ?? null
  })
  yield* Effect.forEach(settled.run, guarded, { discard: true })
})

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const live = yield* Live
    const api = yield* StormApi
    yield* Stream.merge(
      Stream.map(live.state.changes, () => undefined),
      Stream.tick(refusalCheck)
    ).pipe(
      Stream.runForEach(() =>
        settleQueue.pipe(Effect.provideService(Live, live), Effect.provideService(StormApi, api))
      ),
      Effect.forkScoped
    )
  })
)
