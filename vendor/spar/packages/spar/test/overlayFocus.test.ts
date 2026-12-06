import { describe, expect, it } from "@effect/vitest"
import { vi } from "vitest"
import { screen } from "@testing-library/dom"
import { Effect, Schema, pipe } from "effect"
import { Handle, Overlay, Reactive, UiState, View } from "spar"
import * as Testing from "spar/testing"
import { EnteredView, OpeningView } from "./overlays.tsx"

vi.mock(import("../src/render/internal/handle.ts"), async (original) => ({
  ...(await original()),
  withNode: () => Effect.never,
}))

const Panel = pipe(
  Effect.fn("Panel")(function* () {
    const field = yield* Handle.make
    const close = yield* Handle.make

    yield* Overlay.initialFocus(close)

    return { field, close }
  }, Effect.map(EnteredView)),
  View.portal,
)

const Opening = Effect.fn("Opening")(function* () {
  const open = yield* UiState.make("open", Schema.Boolean, false)

  return {
    onOpen: UiState.set(open, true),
    panel: yield* pipe(open, Reactive.when(Panel, {})),
  }
}, Effect.map(OpeningView))

describe("the first focus of an overlay", () => {
  it.live("comes with the layer's content, without waiting on the handle", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Opening)
      yield* Testing.click("button", "Open")

      const close = yield* Testing.find("button", "Close")

      yield* Testing.eventually(() => expect(document.activeElement).toBe(close))
    }),
  )

  it.live("leaves a control alone that took focus as the content arrived", () =>
    Effect.gen(function* () {
      const earlier = new MutationObserver(() => screen.queryByLabelText("Field")?.focus())

      yield* Effect.acquireRelease(
        Effect.sync(() => earlier.observe(document.body, { childList: true, subtree: true })),
        () => Effect.sync(() => earlier.disconnect()),
      )
      yield* Testing.mount(Opening)
      yield* Testing.click("button", "Open")

      const field = yield* Testing.find("textbox", "Field")

      yield* Testing.eventually(() => expect(document.activeElement).toBe(field))
      yield* Effect.sleep("50 millis")
      expect(document.activeElement).toBe(field)
    }).pipe(Effect.scoped),
  )
})
