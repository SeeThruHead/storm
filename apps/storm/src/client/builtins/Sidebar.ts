import { Avatar } from "@storm/design-system/components/Avatar.ts"
import { SliceEntry, SliceNow, SliceRoll, SliceTop } from "@storm/design-system/components/SliceEntry.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { Option, Schema } from "effect"
import { Html } from "effect/ui/html"
import { entryFace } from "../faces.ts"
import { pickSlice } from "../shell/Commands.ts"
import { Placed, register } from "../shell/Component.ts"
import { currentSlice, entries } from "../shell/Derive.ts"
import type { Entry } from "../shell/Derive.ts"
import { LiveRead } from "../shell/Live.ts"
import { Asking, ask, ran } from "../shell/Run.ts"

const rollState = (entry: Entry) => {
  if (entry.unreachable > 0) return "unreachable" as const

  if (entry.running > 0) return "working" as const

  return "asleep" as const
}

const rollLine = (entry: Entry): string =>
  entry.unreachable > 0 ? `${entry.running} running, ${entry.unreachable} unreachable` : `${entry.running} running`

const sizeLine = (entry: Entry): string => `${entry.members.length} ${entry.members.length === 1 ? "agent" : "agents"}`

const EntryRow = (
  h: Html.H<Asking>,
  { entry, current }: { readonly entry: Entry; readonly current: NodeName | null }
) =>
  SliceEntry(h, {
    current: current === entry.slice.node,
    onSelect: ask(pickSlice, { slice: entry.slice.node }),
    children: [
      Avatar(h, { face: entryFace(entry.slice.node, entry.slice.display, entry.leader), size: 32 }),
      SliceTop(h, { name: entry.leader ?? entry.slice.display }),
      SliceRoll(h, { state: rollState(entry), children: rollLine(entry) }),
      SliceNow(h, { children: sizeLine(entry) })
    ]
  }).key(`${entry.slice.node} ${entry.leader ?? ""}`)

export const Sidebar = Html.component({
  name: "Sidebar",
  props: Placed,
  model: Schema.Null,
  message: Asking,
  reads: { live: LiveRead }
}).make({
  init: () => null,
  update: { Asked: ($, request) => $.run(ran(request)) },
  view: (h) => {
    const current = Option.getOrNull(Option.map(currentSlice(h.reads.live), (slice) => slice.node))

    return h.div.class("side").children(
      h.div.class("side-top").children(h.span.class("brand").children("Storm")),
      h.nav
        .class("slices")
        .attr("aria-label", "Chats")
        .children(entries(h.reads.live).map((entry) => EntryRow(h, { entry, current })))
    )
  }
})

export const sidebar = register("storm/sidebar", Sidebar)
