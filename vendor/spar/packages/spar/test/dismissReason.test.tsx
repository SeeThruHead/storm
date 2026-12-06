import { describe, expect, it } from "@effect/vitest"
import { fireEvent, screen } from "@testing-library/dom"
import { Effect, pipe, Schema } from "effect"
import { Overlay, UiState, View } from "spar"
import type { Action } from "spar"
import * as Testing from "spar/testing"

type Why = { readonly onDismiss: (reason: Overlay.DismissReason) => Action }

const Sheet = pipe(
  Effect.fn("Sheet")(
    function* ({ onDismiss }: Why) {
      yield* Overlay.dismissable({ onDismiss })

      return {}
    },
    Effect.map(() => <p>Sheet</p>),
  ),
  View.portal,
)

const Page = Effect.fn("Page")(
  function* () {
    const why = yield* UiState.make("why", Schema.String, "")
    const onDismiss = (reason: Overlay.DismissReason) =>
      UiState.update(why, (now) => `${now}${reason}, `)

    return { why, onDismiss }
  },
  Effect.map((props) => (
    <main>
      <output aria-label="why">{props.why}</output>
      <Sheet onDismiss={props.onDismiss} />
    </main>
  )),
)

describe("what dismisses an overlay", () => {
  it.live("is told whether it was Escape or a press outside", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Page)
      yield* Testing.findText("Sheet")
      yield* Effect.sync(() => fireEvent.keyDown(document.body, { key: "Escape" }))
      yield* Effect.sync(() => fireEvent.pointerDown(screen.getByLabelText("why")))
      yield* Testing.eventually(() =>
        expect(screen.getByLabelText("why").textContent).toBe("escape, outside, "),
      )
      yield* Effect.sync(() => fireEvent.pointerDown(screen.getByText("Sheet")))
      yield* Effect.sleep("20 millis")
      expect(screen.getByLabelText("why").textContent).toBe("escape, outside, ")
    }),
  )
})
