import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiState } from "spar"
import type { Action } from "spar"
import * as Testing from "spar/testing"

const Picker = Effect.fn("Picker")(
  function* () {
    const highlighted = yield* UiState.make("highlighted", Schema.String, "beta")
    const chosen = yield* UiState.make("chosen", Schema.String, "nothing")
    const picks = yield* UiState.make("picks", Schema.Int, 0)
    const pick = (name: string): Action => [
      UiState.set(chosen, name),
      UiState.update(picks, (count) => count + 1),
    ]

    return {
      chosen,
      picks,
      onPick: Effect.gen(function* () {
        const name = yield* highlighted.get

        return pick(name)
      }),
      onSkip: Effect.gen(function* () {
        const name = yield* highlighted.get

        if (name === "beta") return

        return pick(name)
      }),
      onClear: Effect.succeed(UiState.set(chosen, "cleared")),
      onTen: Effect.succeed(
        Effect.gen(function* () {
          yield* UiState.update(picks, (count) => count + 5)
          yield* UiState.update(picks, (count) => count + 5)
        }),
      ),
    }
  },
  Effect.map((props) => (
    <section>
      <button onClick={props.onPick}>Pick</button>
      <button onClick={props.onSkip}>Skip beta</button>
      <button onClick={props.onClear}>Clear</button>
      <button onClick={props.onTen}>Ten more</button>
      <output>
        Chose {props.chosen}, {props.picks} picks
      </output>
    </section>
  )),
)

const Saver = Effect.fn("Saver")(
  function* () {
    const saves = yield* UiState.make("saves", Schema.Int, 0)
    const taps = yield* UiState.make("taps", Schema.Int, 0)

    return {
      saves,
      taps,
      onSave: Effect.as(
        Effect.sleep("100 millis"),
        UiState.update(saves, (count) => count + 1),
      ),
      onTap: UiState.update(taps, (count) => count + 1),
    }
  },
  Effect.map((props) => (
    <section>
      <button onClick={props.onSave}>Save</button>
      <button onClick={props.onTap}>Tap</button>
      <output>
        {props.saves} saves, {props.taps} taps
      </output>
    </section>
  )),
)

describe("a second click while the first click's work runs", () => {
  it.live("is dropped, so slow work runs once per press, and quick work counts every click", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Saver)

      yield* Testing.click("button", "Save")
      yield* Testing.click("button", "Save")
      yield* Testing.click("button", "Tap")
      yield* Testing.click("button", "Tap")
      yield* Testing.findText("1 saves, 2 taps")
      yield* Effect.sleep("150 millis")
      yield* Testing.findText("1 saves, 2 taps")

      yield* Testing.click("button", "Save")
      yield* Testing.findText("2 saves, 2 taps")
    }).pipe(Effect.scoped),
  )
})

describe("an action can be an Effect that works out the action to run", () => {
  it.live("the action it returns runs, and returning nothing runs nothing", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Picker)

      yield* Testing.click("button", "Skip beta")
      yield* Testing.click("button", "Pick")
      yield* Testing.findText("Chose beta, 1 picks")

      yield* Testing.click("button", "Clear")
      yield* Testing.click("button", "Ten more")
      yield* Testing.findText("Chose cleared, 11 picks")
    }).pipe(Effect.scoped),
  )
})
