import type { NodeName } from "@storm/kernel/Ids.ts"
import { ListSessions } from "@storm/sessions/Actions.ts"
import type { SessionSummary } from "@storm/sessions/Session.ts"
import { Effect, Option, Schema, Stream } from "effect"
import { For, Reactive, compose, withEffectProps, withProps } from "spar"
import { define, noEvents } from "../shell/Component.ts"
import { chatAgent } from "../shell/Derive.ts"
import type { LiveState } from "../shell/Live.ts"
import { Sdk } from "../shell/Sdk.ts"

const NoOptions = Schema.Struct({})

const none: ReadonlyArray<SessionSummary> = []

const statusLine = (state: LiveState): string =>
  Option.match(
    Option.flatMap(chatAgent(state), (agent) => Option.fromNullishOr(state.statuses[agent])),
    { onNone: () => "Not started", onSome: (status) => `${status.state}: ${status.note}` }
  )

const name = (state: LiveState): string => Option.getOrElse(chatAgent(state), () => "Nobody picked")

const pickedAgent = (state: LiveState): NodeName | null => Option.getOrNull(chatAgent(state))

export const AgentPanel = define({
  name: "storm/agent-panel",
  options: NoOptions,
  publishes: noEvents,
  view: compose(
    withProps({ options: NoOptions }),
    withEffectProps(
      Effect.fnUntraced(function* () {
        const sdk = yield* Sdk
        const agent = sdk.live.select(pickedAgent)
        const sessionsOf = (picked: NodeName | null) =>
          picked === null
            ? Effect.succeed(none)
            : sdk.actions.call(ListSessions, { agent: picked }).pipe(
                Effect.tapCause((cause) => Effect.logWarning("Could not list sessions", cause)),
                Effect.orElseSucceed(() => none)
              )
        const sessions = yield* Reactive.fromStream(
          none,
          Stream.concat(Stream.fromEffect(agent.get), agent.changes).pipe(
            Stream.changes,
            Stream.switchMap((picked) => Stream.fromEffect(sessionsOf(picked)))
          )
        )
        return { name: sdk.live.select(name), status: sdk.live.select(statusLine), sessions }
      })
    )
  )((props) => (
    <aside class="agent-panel" aria-label="Agent">
      <h2>{props.name}</h2>
      <p class="muted">{props.status}</p>
      <h3>Sessions</h3>
      <ul>
        <For each={props.sessions} by={(session) => session.id}>
          {(session) => <li>{Reactive.map(session, (now) => now.title)}</li>}
        </For>
      </ul>
    </aside>
  ))
})
