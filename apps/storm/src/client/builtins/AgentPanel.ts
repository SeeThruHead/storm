import type { NodeName } from "@storm/kernel/Ids.ts"
import { ListSessions } from "@storm/sessions/Actions.ts"
import { SessionSummary } from "@storm/sessions/Session.ts"
import { Effect, Option, Schema, Stream } from "effect"
import { Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Placed, register } from "../shell/Component.ts"
import { chatAgent } from "../shell/Derive.ts"
import { Live, LiveRead } from "../shell/Live.ts"
import type { LiveState } from "../shell/Live.ts"
import { StormApi } from "../shell/StormApi.ts"

const none: ReadonlyArray<SessionSummary> = []

const statusLine = (state: LiveState): string =>
  Option.match(
    Option.flatMap(chatAgent(state), (agent) => Option.fromNullishOr(state.statuses[agent])),
    { onNone: () => "Not started", onSome: (status) => `${status.state}: ${status.note}` }
  )

const name = (state: LiveState): string => Option.getOrElse(chatAgent(state), () => "Nobody picked")

const pickedAgent = (state: LiveState): NodeName | null => Option.getOrNull(chatAgent(state))

const Message = UiSchema.TaggedEnum({ SessionsListed: { sessions: Schema.Array(SessionSummary) } })

type Message = typeof Message.Type

const sessionsOf = (picked: NodeName | null) =>
  picked === null
    ? Effect.succeed(none)
    : Effect.flatMap(Effect.service(StormApi), (api) => api.call(ListSessions._tag, { agent: picked })).pipe(
        Effect.tapCause((cause) => Effect.logWarning("Could not list sessions", cause)),
        Effect.orElseSucceed(() => none)
      )

const listed = (sessions: ReadonlyArray<SessionSummary>): Message => Message.SessionsListed({ sessions })

const sessionsOfPicked = Subscription.make(
  "SessionsOfPicked",
  Stream.unwrap(
    Effect.map(Effect.service(Live), (live) =>
      live.state.watch(pickedAgent).pipe(Stream.switchMap((picked) => Stream.fromEffect(sessionsOf(picked))))
    )
  ).pipe(Stream.map(listed))
)

export const AgentPanel = Html.component({
  name: "AgentPanel",
  props: Placed,
  model: Schema.Struct({ sessions: Schema.Array(SessionSummary) }),
  message: Message,
  reads: { live: LiveRead }
}).make({
  init: () => ({ sessions: none }),
  update: { SessionsListed: ($, { sessions }) => $.evolve({ sessions }) },
  subscriptions: () => [sessionsOfPicked],
  view: (h, model) =>
    h.aside
      .class("agent-panel")
      .attr("aria-label", "Agent")
      .children(
        h.h2.children(name(h.reads.live)),
        h.p.class("muted").children(statusLine(h.reads.live)),
        h.h3.children("Sessions"),
        h.ul.children(model.sessions.map((session) => h.li.key(session.id).children(session.title)))
      )
})

export const agentPanel = register("storm/agent-panel", AgentPanel)
