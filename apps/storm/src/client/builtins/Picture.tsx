import { ImageBlock } from "@storm/design-system/components/Blocks.tsx"
import { Dialog, DialogFoot } from "@storm/design-system/components/Dialog.tsx"
import { Effect, Schema, pipe } from "effect"
import { Props, Reactive, UiState, compose, withEffectProps, withProps } from "spar"
import type { Picture } from "../shell/Thread.ts"

const FullPicture = compose(withProps({ caption: Schema.String, src: Schema.String, onClose: Props.Action }))(
  (props) => (
    <Dialog title={props.caption} onClose={props.onClose}>
      <img class="picture-full" src={props.src} alt={props.caption} />
      <DialogFoot>
        <button type="button" class="btn" onClick={props.onClose}>
          Close
        </button>
      </DialogFoot>
    </Dialog>
  )
)

export const PictureRow = compose(
  withProps({ picture: Props.Reactive(Schema.Any) }),
  withEffectProps(
    Effect.fnUntraced(function* (props: { readonly picture: Reactive.Reactive<Picture> }) {
      const first = yield* props.picture.get
      const open = yield* UiState.make("open", Schema.Boolean, false)
      const onClose = UiState.set(open, false)
      return {
        caption: first.caption,
        src: first.src,
        onOpen: UiState.set(open, true),
        full: yield* pipe(open, Reactive.when(FullPicture, { caption: first.caption, src: first.src, onClose }))
      }
    })
  )
)((props) => (
  <>
    <ImageBlock caption={props.caption} onOpen={props.onOpen}>
      <img src={props.src} alt={props.caption} />
    </ImageBlock>
    {props.full}
  </>
))
