import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"

type Holding<M, R> = { readonly children: View.Input<M, R> }

export const PanelHead = <M, R = never>(
  h: Html.H<M>,
  { title, children }: Holding<M, R> & { readonly title: string }
) => h.header.class("panel-head").children(h.h2.class("panel-title").children(title), children)

export const PanelSub = <M, R = never>(h: Html.H<M>, { children }: Holding<M, R>) =>
  h.span.class("panel-sub").children(children)

export const PanelTools = <M, R = never>(h: Html.H<M>, { children }: Holding<M, R>) =>
  h.div.class("panel-tools").children(children)

export const PanelBody = <M, R = never>(h: Html.H<M>, { children }: Holding<M, R>) =>
  h.div.class("panel-body").children(children)

export const Panel = <M, R = never>(h: Html.H<M>, { label, children }: Holding<M, R> & { readonly label: string }) =>
  h.section.class("panel").attr("aria-label", label).children(children)
