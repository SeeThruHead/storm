import { Effect, Schema, pipe } from "effect"
import { Reactive, UiState, compose, withProps } from "spar"
import { Dialog, DialogFoot } from "@storm/design-system/components/Dialog.tsx"
import { StoryCase, StoryFrame } from "../StoryFrame.tsx"

export const DialogStory = compose(
  withProps({}),
  Effect.fn("DialogStory.make")(function* () {
    const open = yield* UiState.make("open", Schema.Boolean, true)
    const close = UiState.set(open, false)
    return {
      onOpen: UiState.set(open, true),
      dialog: yield* pipe(
        open,
        Reactive.when(
          compose(withProps({}))(() => (
            <Dialog title="Rename the slice" onClose={close}>
              <p>The name shows in the sidebar and on every card in the slice.</p>
              <DialogFoot>
                <button type="button" class="btn" onClick={close}>
                  Cancel
                </button>
                <button type="button" class="btn primary" onClick={close}>
                  Rename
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
  <StoryFrame title="Dialog">
    <StoryCase title="Open over the page; Escape or a button closes it">
      <button type="button" class="btn" onClick={props.onOpen}>
        Open the dialog
      </button>
      {props.dialog}
    </StoryCase>
  </StoryFrame>
))
