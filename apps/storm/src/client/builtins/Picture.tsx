import { ImageBlock } from "@storm/design-system/components/Blocks.tsx"
import { Dialog, DialogFoot } from "@storm/design-system/components/Dialog.tsx"
import { Effect, Schema } from "effect"
import { UiState, View } from "spar"
import type { Reactive } from "spar"
import type { Picture } from "../shell/Thread.ts"

export const PictureRow = Effect.fn("PictureRow")(
  function* (props: { readonly picture: Reactive.Reactive<Picture> }) {
    const first = yield* props.picture.get
    const open = yield* UiState.make("open", Schema.Boolean, false)

    return {
      caption: first.caption,
      src: first.src,
      open: UiState.value(open),
      onOpen: UiState.set(open, true),
      onClose: UiState.set(open, false)
    }
  },
  Effect.map(
    View.of((props) => (
      <>
        <ImageBlock caption={props.caption} onOpen={props.onOpen}>
          <img src={props.src} alt={props.caption} />
        </ImageBlock>
        {props.open ? (
          <Dialog title={props.caption} onClose={props.onClose}>
            <img class="picture-full" src={props.src} alt={props.caption} />
            <DialogFoot>
              <button type="button" class="btn" onClick={props.onClose}>
                Close
              </button>
            </DialogFoot>
          </Dialog>
        ) : null}
      </>
    ))
  )
)
