import { Schema } from "effect"
import type { Html } from "effect/ui/html"
import { flag, hiddenUnless } from "../aria.ts"
import { shownTicks } from "../rail/ticks.ts"

export const RailItem = Schema.Struct({ id: Schema.String, label: Schema.String, reply: Schema.String })

export type RailItem = typeof RailItem.Type

type Tick = RailItem & { readonly place: string; readonly current: boolean }

const ticksOf = (items: ReadonlyArray<RailItem>, active: string | null): ReadonlyArray<Tick> => {
  const current = active ?? items.at(-1)?.id

  return shownTicks(items, current === undefined ? [] : [current]).map((item) => ({
    ...item,
    place: `Message ${items.indexOf(item) + 1} of ${items.length}: ${item.label}`,
    current: item.id === current
  }))
}

const RailTick = <M>(h: Html.H<M>, { tick, onJump }: { readonly tick: Tick; readonly onJump: (id: string) => M }) =>
  h.span
    .key(tick.id)
    .class("rail-slot")
    .children(
      h.button
        .class("rail-tick")
        .attrs({
          type: "button",
          "aria-current": flag(tick.current),
          "aria-label": tick.place,
          "aria-describedby": `rail-card-${tick.id}`
        })
        .on("click", onJump(tick.id))
        .children(h.span.class("rail-mark").attr("aria-hidden", "true")),
      h.span
        .class("rail-card")
        .attrs({ role: "tooltip", id: `rail-card-${tick.id}` })
        .children(
          h.span.class("rail-prompt").children(tick.label),
          h.span
            .class("rail-reply")
            .attr("hidden", hiddenUnless(tick.reply !== ""))
            .children(tick.reply)
        )
    )

export const MessageRail = <M>(
  h: Html.H<M>,
  props: { readonly items: ReadonlyArray<RailItem>; readonly active: string | null; readonly onJump: (id: string) => M }
) =>
  h.nav
    .class("rail")
    .attr("aria-label", "Your messages")
    .children(ticksOf(props.items, props.active).map((tick) => RailTick(h, { tick, onJump: props.onJump })))
