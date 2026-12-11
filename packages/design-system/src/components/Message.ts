import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Avatar, Face } from "./Avatar.ts"

const speakerOf = (face: Face): string => (Face.isAnyOf(["Me"])(face) ? "Shane" : face.who)

export const Message = <M, R = never>(
  h: Html.H<M>,
  props: { readonly face: Face; readonly who: string; readonly time: string; readonly children: View.Input<M, R> }
) =>
  h.article
    .class("msg")
    .attr("aria-label", `Message from ${speakerOf(props.face)}`)
    .children(
      h.div.children(Avatar(h, { face: props.face, size: 32 })),
      h.div.children(
        h.div.class("who").children(props.who, h.time.children(props.time)),
        h.div.class("msg-body").children(props.children)
      )
    )
