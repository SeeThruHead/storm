import type { Terminal } from "@storm/sessions/Terminal.ts"
import { Effect, Schema } from "effect"
import { For, Reactive, Show, compose, withEffectProps, withProps } from "spar"
import { define, noEvents } from "../shell/Component.ts"
import { panes } from "../shell/Derive.ts"
import { ComponentName, Placement } from "../shell/Layout.ts"
import type { LiveState, Page } from "../shell/Live.ts"
import { Mount } from "../shell/Mount.tsx"
import { Sdk } from "../shell/Sdk.ts"

const NoOptions = Schema.Struct({})

const liveGraph = Reactive.succeed({ component: ComponentName.make("storm/live-graph") })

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

export const Main = define({
  name: "storm/main",
  options: NoOptions,
  publishes: noEvents,
  view: compose(
    withProps({ options: NoOptions }),
    withEffectProps(
      Effect.fnUntraced(function* () {
        const sdk = yield* Sdk
        return {
          onPage: sdk.live.select((state) => isPlainPage(state.viewer.page)),
          onInbox: sdk.live.select((state) => state.viewer.page === "inbox"),
          onTimeline: sdk.live.select((state) => state.viewer.page === "timeline"),
          onGraph: sdk.live.select((state) => state.viewer.page === "graph"),
          onSettings: sdk.live.select((state) => state.viewer.page === "settings"),
          onChat: sdk.live.select((state) => state.viewer.page === null),
          pageTitle: sdk.live.select(pageTitle),
          chat: Reactive.succeed(chatPlacement),
          panes: sdk.live.select(panes),
          split: sdk.live.select((state) => panes(state).length > 0),
          performance: sdk.live.select((state) => state.viewer.performance)
        }
      })
    )
  )((props) => (
    <div class="stage-host">
      <Show when={props.performance}>
        <Mount placement={Reactive.succeed(performancePlacement)} />
      </Show>
      <Show when={props.onPage}>
        <section class="stage-area" aria-label={props.pageTitle}>
          <h2>{props.pageTitle}</h2>
          <p class="muted">This page arrives with its own ticket.</p>
        </section>
      </Show>
      <Show when={props.onInbox}>
        <Mount placement={Reactive.succeed(inboxPlacement)} />
      </Show>
      <Show when={props.onTimeline}>
        <Mount placement={Reactive.succeed(timelinePlacement)} />
      </Show>
      <Show when={props.onGraph}>
        <div class="graph-page">
          <Mount placement={liveGraph} />
          <Mount placement={graphEditor} />
        </div>
      </Show>
      <Show when={props.onSettings}>
        <Mount placement={Reactive.succeed(settingsPlacement)} />
      </Show>
      <Show when={props.onChat}>
        <Mount placement={props.chat} />
      </Show>
      <Show when={props.split}>
        <div class="panes" role="group" aria-label="Panes">
          <For each={props.panes} by={(terminal) => terminal.id}>
            {(terminal) => <Mount placement={Reactive.map(terminal, placementOf)} />}
          </For>
        </div>
      </Show>
    </div>
  ))
})
