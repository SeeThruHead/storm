import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"

type Holding<M, R> = { readonly children: View.Input<M, R> }

export const Dialog = <M, R = never>(
  h: Html.H<M>,
  { title, onClose, children }: Holding<M, R> & { readonly title: string; readonly onClose: M }
) =>
  h.dialog
    .class("dialog")
    .modal(true)
    .attr("aria-label", title)
    .on("cancel", onClose)
    .children(h.h2.children(title), children)

export const DialogFoot = <M, R = never>(h: Html.H<M>, { children }: Holding<M, R>) =>
  h.div.class("dialog-foot").children(children)
