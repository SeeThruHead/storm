import { Effect, Option, Schema } from "effect"
import { Show, compose, withEffectProps, withProps } from "spar"
import { define, noEvents } from "../shell/Component.ts"
import { chatAgent } from "../shell/Derive.ts"
import type { LiveState, Page } from "../shell/Live.ts"
import { Sdk } from "../shell/Sdk.ts"

const NoOptions = Schema.Struct({})

const pageTitles: Readonly<Record<Page, string>> = {
  inbox: "Inbox",
  timeline: "Timeline",
  graph: "Team graph",
  settings: "Settings",
  search: "Search"
}

const pageTitle = (state: LiveState): string => (state.viewer.page === null ? "" : pageTitles[state.viewer.page])

const chatTitle = (state: LiveState): string =>
  Option.match(chatAgent(state), { onNone: () => "No one to chat with here", onSome: (agent) => `Chat with ${agent}` })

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
          onPage: sdk.live.select((state) => state.viewer.page !== null),
          onChat: sdk.live.select((state) => state.viewer.page === null),
          pageTitle: sdk.live.select(pageTitle),
          chatTitle: sdk.live.select(chatTitle)
        }
      })
    )
  )((props) => (
    <div class="stage-host">
      <Show when={props.onPage}>
        <section class="stage-area" aria-label={props.pageTitle}>
          <h2>{props.pageTitle}</h2>
          <p class="muted">This page arrives with its own ticket.</p>
        </section>
      </Show>
      <Show when={props.onChat}>
        <section class="stage-area" aria-label="Chat">
          <h2>{props.chatTitle}</h2>
          <p class="muted">Messages arrive with the chat ticket.</p>
        </section>
      </Show>
    </div>
  ))
})
