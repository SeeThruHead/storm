import type { Terminal } from "@storm/sessions/Terminal.ts"
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { Placed, placed, register } from "../shell/Component.ts"
import { panes } from "../shell/Derive.ts"
import { ComponentName } from "../shell/Layout.ts"
import type { Placement } from "../shell/Layout.ts"
import { LiveRead } from "../shell/Live.ts"
import type { LiveState, Page } from "../shell/Live.ts"

const pageTitles: Readonly<Record<Page, string>> = {
  inbox: "Inbox",
  timeline: "Timeline",
  graph: "Graph",
  settings: "Settings",
  search: "Search"
}

const placement = (component: string): Placement => ({ component: ComponentName.make(component), options: {} })

const ownPages: ReadonlyMap<Page, Placement> = new Map([
  ["inbox", placement("storm/inbox")],
  ["timeline", placement("storm/timeline")],
  ["settings", placement("storm/settings")]
])

const graphPage = [placement("storm/live-graph"), placement("storm/graph-editor")]

const chat = placement("storm/chat")

const performance = placement("storm/performance")

const terminalPane = ComponentName.make("storm/terminal")

const placementOf = (terminal: Terminal): Placement => ({ component: terminalPane, options: { terminal: terminal.id } })

const PlainPage = <M>(h: Html.H<M>, page: Page) =>
  h.section
    .class("stage-area")
    .attr("aria-label", pageTitles[page])
    .children(h.h2.children(pageTitles[page]), h.p.class("muted").children("This page arrives with its own ticket."))

const GraphPage = <M>(h: Html.H<M>) => h.div.class("graph-page").children(graphPage.map((each) => placed(h, each)))

const PageArea = <M>(h: Html.H<M>, page: Page | null) => {
  if (page === null) return placed(h, chat)

  if (page === "graph") return GraphPage(h)

  const own = ownPages.get(page)

  return own === undefined ? PlainPage(h, page) : placed(h, own)
}

const Panes = <M>(h: Html.H<M>, state: LiveState) => {
  const open = panes(state)

  if (open.length === 0) return null

  return h.div
    .class("panes")
    .attrs({ role: "group", "aria-label": "Panes" })
    .children(open.map((terminal) => placed(h, placementOf(terminal), terminal.id)))
}

export const Main = Html.component({
  name: "Main",
  props: Placed,
  model: Schema.Null,
  message: Schema.Never,
  reads: { live: LiveRead }
}).make({
  init: () => null,
  update: {},
  view: (h) =>
    h.div
      .class("stage-host")
      .children(
        h.reads.live.viewer.performance ? placed(h, performance) : null,
        PageArea(h, h.reads.live.viewer.page),
        Panes(h, h.reads.live)
      )
})

export const main = register("storm/main", Main)
