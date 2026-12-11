import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { flag } from "../aria.ts"
import { StatusDot } from "./Status.ts"
import type { AgentState } from "./Status.ts"

type Holding<M, R> = { readonly children: View.Input<M, R> }

export const SliceEntry = <M, R = never>(
  h: Html.H<M>,
  { current, onSelect, children }: Holding<M, R> & { readonly current: boolean; readonly onSelect: M }
) =>
  h.button
    .class("slice")
    .attrs({ type: "button", "aria-current": flag(current) })
    .on("click", onSelect)
    .children(children)

export const SliceTop = <M, R = never>(
  h: Html.H<M>,
  { name, children }: { readonly name: string; readonly children?: View.Input<M, R> }
) => h.span.class("sl-top").children(h.span.class("sl-name").children(name), children)

export const SliceNew = <M>(h: Html.H<M>) => h.span.class("sl-new").children("new")

export const SliceHeads = <M, R = never>(h: Html.H<M>, { children }: Holding<M, R>) =>
  h.span.class("sl-heads").children(children)

export const SliceHead = <M, R = never>(
  h: Html.H<M>,
  { running, children }: Holding<M, R> & { readonly running: boolean }
) => h.span.attr("data-running", flag(running)).children(children)

export const SliceRoll = <M, R = never>(
  h: Html.H<M>,
  { state, children }: Holding<M, R> & { readonly state: AgentState }
) => h.span.class("sl-roll").children(StatusDot(h, { state }), children)

export const SliceNow = <M, R = never>(h: Html.H<M>, { children }: Holding<M, R>) =>
  h.span.class("sl-now").children(children)
