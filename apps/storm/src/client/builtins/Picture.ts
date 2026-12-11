import { ImageBlock } from "@storm/design-system/components/Blocks.ts"
import { Dialog, DialogFoot } from "@storm/design-system/components/Dialog.ts"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const Message = UiSchema.TaggedEnum({ Opened: {}, Closed: {} })

type Message = typeof Message.Type

const FullSize = (h: Html.H<Message>, { caption, src }: { readonly caption: string; readonly src: string }) =>
  Dialog(h, {
    title: caption,
    onClose: Message.Closed(),
    children: [
      h.img.class("picture-full").attrs({ src, alt: caption }),
      DialogFoot(h, {
        children: h.button.attrs({ type: "button", class: "btn" }).on("click", Message.Closed()).children("Close")
      })
    ]
  })

export const PictureRow = Html.component({
  name: "PictureRow",
  props: Schema.Struct({ caption: Schema.String, src: Schema.String }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: Message
}).make({
  init: () => ({ open: false }),
  update: {
    Opened: ($) => $.evolve({ open: true }),
    Closed: ($) => $.evolve({ open: false })
  },
  view: (h, model) => {
    const { caption, src } = h.props

    return h.div
      .class("picture")
      .children(
        ImageBlock(h, { caption, onOpen: Message.Opened(), children: h.img.attrs({ src, alt: caption }) }),
        model.open ? FullSize(h, { caption, src }) : null
      )
  }
})
