import { expect, it } from "@effect/vitest"
import { fireEvent } from "@testing-library/dom"
import { Effect, Schema } from "effect"
import { UiState, View } from "spar"
import * as Testing from "spar/testing"
import { Dialog, DialogFoot } from "./Dialog.tsx"

const Page = Effect.fn("Page")(
  function* () {
    const open = yield* UiState.make("open", Schema.Boolean, true)

    return { open: UiState.value(open), onClose: UiState.set(open, false) }
  },
  Effect.map(
    View.of((props) => (
      <main>
        <p>Behind the dialog</p>
        {props.open ? (
          <Dialog title="Rename the slice" onClose={props.onClose}>
            <p>Pick a new name.</p>
            <DialogFoot>
              <button type="button" class="btn">
                Cancel
              </button>
            </DialogFoot>
          </Dialog>
        ) : null}
      </main>
    ))
  )
)

it.live("a dialog sits over the page with its title as its name, keeps focus inside, and Escape closes it", () =>
  Effect.gen(function* () {
    yield* Testing.mount(Page)
    const dialog = yield* Testing.find("dialog", "Rename the slice")
    expect(dialog.getAttribute("aria-modal")).toBe("true")
    const behind = yield* Testing.findText("Behind the dialog")
    expect(behind.closest("[inert]")).not.toBeNull()
    yield* Effect.sync(() => fireEvent.keyDown(document, { key: "Escape" }))
    yield* Testing.gone("dialog")
  }).pipe(Effect.scoped)
)
