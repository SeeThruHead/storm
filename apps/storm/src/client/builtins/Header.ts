import { Option, Schema } from "effect"
import { Html } from "effect/ui/html"
import { Placed, register } from "../shell/Component.ts"
import { cards, currentSlice } from "../shell/Derive.ts"
import { LiveRead } from "../shell/Live.ts"
import type { LiveState } from "../shell/Live.ts"

const title = (state: LiveState): string =>
  Option.match(currentSlice(state), { onNone: () => "Storm", onSome: (slice) => slice.display })

const summary = (state: LiveState): string => {
  const all = cards(state)
  const running = all.filter((card) => card.state !== "asleep" && card.state !== "none" && card.state !== "unreachable")

  const process = Option.match(currentSlice(state), {
    onNone: () => "",
    onSome: (slice) => `, ${slice.process.display}`
  })

  return `${running.length} running, ${all.length} ${all.length === 1 ? "agent" : "agents"}${process}`
}

export const Header = Html.component({
  name: "Header",
  props: Placed,
  model: Schema.Null,
  message: Schema.Never,
  reads: { live: LiveRead }
}).make({
  init: () => null,
  update: {},
  view: (h) =>
    h.header
      .class("head")
      .children(h.h1.children(title(h.reads.live)), h.span.class("muted").children(summary(h.reads.live)))
})

export const header = register("storm/header", Header)
