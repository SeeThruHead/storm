import { expect, it } from "@effect/vitest"
import { fireEvent } from "@testing-library/dom"
import { Effect, Schema, pipe } from "effect"
import { Reactive, UiState, compose, withProps } from "spar"
import * as Testing from "spar/testing"
import { Dialog, DialogFoot } from "./Dialog.tsx"

const Page = compose(
  Effect.fn("Page.make")(function* () {
    const open = yield* UiState.make("open", Schema.Boolean, true)
    return {
      dialog: yield* pipe(
        open,
        Reactive.when(
          compose(withProps({}))(() => (
            <Dialog title="Rename the slice" onClose={UiState.set(open, false)}>
              <p>Pick a new name.</p>
              <DialogFoot>
                <button type="button" class="btn">
                  Cancel
                </button>
              </DialogFoot>
            </Dialog>
          )),
          {}
        )
      )
    }
  })
)((props) => (
  <main>
    <p>Behind the dialog</p>
    {props.dialog}
  </main>
))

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
