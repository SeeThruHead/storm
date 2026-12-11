import { Schema } from "effect"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"

export const Tone = Schema.Literals(["plain", "accent", "done", "blocked"])

export type Tone = typeof Tone.Type

export const Chip = <M, R = never>(
  h: Html.H<M>,
  { tone, children }: { readonly tone: Tone; readonly children: View.Input<M, R> }
) => h.span.class("chip").attr("data-tone", tone).children(children)
