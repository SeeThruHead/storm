import { Schema } from "effect"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { flag } from "../aria.ts"
import { StatusDot } from "./Status.ts"
import type { AgentState } from "./Status.ts"

type Holding<M, R> = { readonly children: View.Input<M, R> }

export const TeamCard = <M, R = never>(
  h: Html.H<M>,
  { picked, onPick, children }: Holding<M, R> & { readonly picked: boolean; readonly onPick: M }
) =>
  h.button
    .class("card")
    .attrs({ type: "button", "aria-pressed": flag(picked) })
    .on("click", onPick)
    .children(children)

export const CardTop = <M>(h: Html.H<M>, { name, time }: { readonly name: string; readonly time: string }) =>
  h.span.class("card-top").children(h.span.class("card-name").children(name), h.span.class("card-time").children(time))

export const CardDoing = <M, R = never>(
  h: Html.H<M>,
  { state, children }: Holding<M, R> & { readonly state: AgentState }
) => h.span.class("card-doing").children(StatusDot(h, { state }), h.span.class("txt").children(children))

export const CardWork = <M, R = never>(h: Html.H<M>, { children }: Holding<M, R>) =>
  h.span.class("card-work").children(children)

export const Machine = <M>(h: Html.H<M>, { name, offline }: { readonly name: string; readonly offline: boolean }) =>
  h.span.class("mach").attr("data-offline", flag(offline)).children(name)

export const StageTone = Schema.Literals(["moving", "failed", "merged"])

export type StageTone = typeof StageTone.Type

export const Stage = <M, R = never>(h: Html.H<M>, { tone, children }: Holding<M, R> & { readonly tone: StageTone }) =>
  h.span.class("stage").attr("data-tone", tone).children(children)

export const Server = <M>(h: Html.H<M>, { port }: { readonly port: number }) => h.span.class("srv").children(`:${port}`)

export const CardText = <M, R = never>(h: Html.H<M>, { children }: Holding<M, R>) =>
  h.span.class("txt").children(children)
