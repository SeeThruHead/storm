import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Events, UiState, View } from "spar"
import type { Action } from "spar"
import * as Testing from "spar/testing"

const makeList = (capture: boolean) =>
  Effect.fn("List")(
    function* () {
      const pending = yield* UiState.make("pending", Schema.String, "")
      const went = yield* UiState.make("went", Schema.String, "nowhere")
      const menu = yield* UiState.make("menu", Schema.String, "closed")

      yield* Events.onWindow(
        "keydown",
        (event) =>
          Effect.map(pending.get, (before): Action => {
            if (event.key === "g") return UiState.set(pending, "g")
            if (before !== "g" || event.key !== "s") return UiState.set(pending, "")

            return [
              Effect.sync(() => event.stopPropagation()),
              UiState.set(went, "settings"),
              UiState.set(pending, ""),
            ]
          }),
        { capture },
      )

      return {
        went: UiState.value(went),
        menu: UiState.value(menu),
        onKey: (event: KeyboardEvent) => (event.key === "s" ? UiState.set(menu, "open") : []),
      }
    },
    Effect.map(
      View.of(({ went, menu, onKey }) => (
        <main>
          <button onKeydown={onKey}>Row</button>
          <p>Went {went}</p>
          <p>Menu {menu}</p>
        </main>
      )),
    ),
  )

const pressed = Effect.fnUntraced(function* (capture: boolean, keys: ReadonlyArray<string>) {
  const play = yield* Testing.play(makeList(capture))
  const row = yield* play.find("button", "Row")

  yield* Effect.sync(() => row.focus())
  yield* Effect.forEach(keys, play.press, { discard: true })

  return [yield* play.has("Went settings"), yield* play.has("Menu open")]
})

describe("a window key listener in the capture phase", () => {
  it.effect("decides from held state, before the focused element hears the key, to keep it", () =>
    Effect.gen(function* () {
      expect(yield* pressed(true, ["g", "s"])).toEqual([true, false])
      expect(yield* pressed(true, ["s"])).toEqual([false, true])
      expect(yield* pressed(true, ["g", "x", "s"])).toEqual([false, true])
    }).pipe(Effect.scoped),
  )

  it.effect("comes after the focused element when it listens as the key bubbles", () =>
    Effect.gen(function* () {
      expect(yield* pressed(false, ["g", "s"])).toEqual([true, true])
    }).pipe(Effect.scoped),
  )
})
