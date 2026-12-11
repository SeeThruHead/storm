import { Effect, Schema } from "effect"
import { UiState, View } from "spar"
import { Dialog, DialogFoot } from "@storm/design-system/components/Dialog.tsx"
import { StoryCase, StoryFrame } from "../StoryFrame.tsx"

export const DialogStory = Effect.fn("DialogStory")(
  function* () {
    const open = yield* UiState.make("open", Schema.Boolean, true)

    return { open: UiState.value(open), onOpen: UiState.set(open, true), onClose: UiState.set(open, false) }
  },
  Effect.map(
    View.of((props) => (
      <StoryFrame title="Dialog">
        <StoryCase title="Open over the page; Escape or a button closes it">
          <button type="button" class="btn" onClick={props.onOpen}>
            Open the dialog
          </button>
          {props.open ? (
            <Dialog title="Rename the slice" onClose={props.onClose}>
              <p>The name shows in the sidebar and on every card in the slice.</p>
              <DialogFoot>
                <button type="button" class="btn" onClick={props.onClose}>
                  Cancel
                </button>
                <button type="button" class="btn primary" onClick={props.onClose}>
                  Rename
                </button>
              </DialogFoot>
            </Dialog>
          ) : null}
        </StoryCase>
      </StoryFrame>
    ))
  )
)
