import type { Terminal } from "@storm/sessions/Terminal.ts"
import { Effect, Schema } from "effect"
import { Reactive, View } from "spar"
import { define, noEvents } from "../shell/Component.ts"
import { panes } from "../shell/Derive.ts"
import { ComponentName, Placement } from "../shell/Layout.ts"
import type { LiveState, Page } from "../shell/Live.ts"
import { Mount } from "../shell/Mount.tsx"
import { Sdk } from "../shell/Sdk.ts"
import { listenForSweeps } from "./sweep.ts"

const NoOptions = Schema.Struct({})

const liveGraph = Reactive.succeed({ component: ComponentName.make("storm/live-graph") })

listenForSweeps()

const onlyView = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("view")

const shows = (view: string): boolean => onlyView === null || onlyView === view

const thothGraph = Reactive.succeed({ component: ComponentName.make("storm/thoth-graph") })

const graphEditor = Reactive.succeed({ component: ComponentName.make("storm/graph-editor") })

const pageTitles: Readonly<Record<Page, string>> = {
  inbox: "Inbox",
  timeline: "Timeline",
  graph: "Graph",
  settings: "Settings",
  search: "Search"
}

const chatPlacement = Schema.decodeSync(Placement)({ component: "storm/chat" })

const ownPages: ReadonlyArray<Page> = ["inbox", "timeline", "graph", "settings"]

const isPlainPage = (page: Page | null): boolean => page !== null && !ownPages.includes(page)

const pageTitle = (state: LiveState): string => (state.viewer.page === null ? "" : pageTitles[state.viewer.page])

const terminalPane = ComponentName.make("storm/terminal")

const inboxPlacement: Placement = { component: ComponentName.make("storm/inbox"), options: {} }

const settingsPlacement: Placement = { component: ComponentName.make("storm/settings"), options: {} }

const timelinePlacement: Placement = { component: ComponentName.make("storm/timeline"), options: {} }

const performancePlacement: Placement = { component: ComponentName.make("storm/performance"), options: {} }

const placementOf = (terminal: Terminal): Placement => ({ component: terminalPane, options: { terminal: terminal.id } })

const chat = Reactive.succeed(chatPlacement)

const inbox = Reactive.succeed(inboxPlacement)

const settings = Reactive.succeed(settingsPlacement)

const timeline = Reactive.succeed(timelinePlacement)

const performance = Reactive.succeed(performancePlacement)

export const Main = define({
  name: "storm/main",
  options: NoOptions,
  publishes: noEvents,
  view: Effect.fn("Main")(
    function* (_props: { readonly options: typeof NoOptions.Type }) {
      const sdk = yield* Sdk
      return {
        onPage: sdk.live.select((state) => isPlainPage(state.viewer.page)),
        onInbox: sdk.live.select((state) => state.viewer.page === "inbox"),
        onTimeline: sdk.live.select((state) => state.viewer.page === "timeline"),
        onGraph: sdk.live.select((state) => state.viewer.page === "graph"),
        onSettings: sdk.live.select((state) => state.viewer.page === "settings"),
        onChat: sdk.live.select((state) => state.viewer.page === null),
        pageTitle: sdk.live.select(pageTitle),
        panes: sdk.live.select(panes),
        split: sdk.live.select((state) => panes(state).length > 0),
        performance: sdk.live.select((state) => state.viewer.performance)
      }
    },
    Effect.map(
      View.of((props) => (
        <div class="stage-host">
          {props.performance ? <Mount placement={performance} /> : null}
          {props.onPage ? (
            <section class="stage-area" aria-label={props.pageTitle}>
              <h2>{props.pageTitle}</h2>
              <p class="muted">This page arrives with its own ticket.</p>
            </section>
          ) : null}
          {props.onInbox ? <Mount placement={inbox} /> : null}
          {props.onTimeline ? <Mount placement={timeline} /> : null}
          {props.onGraph ? (
            <div class="graph-page">
              {shows("svg") ? <Mount placement={liveGraph} /> : null}
              {shows("thoth") ? <Mount placement={thothGraph} /> : null}
              <Mount placement={graphEditor} />
            </div>
          ) : null}
          {props.onSettings ? <Mount placement={settings} /> : null}
          {props.onChat ? <Mount placement={chat} /> : null}
          {props.split ? (
            <div class="panes" role="group" aria-label="Panes">
              {props.panes.map((terminal) => (
                <Mount key={terminal.id} placement={View.live(placementOf(terminal))} />
              ))}
            </div>
          ) : null}
        </div>
      ))
    )
  )
})
