import { FilterChips } from "@storm/design-system/components/FilterChips.tsx"
import { FactId } from "@storm/kernel/Ids.ts"
import { WatchFacts } from "@storm/timeline/Actions.ts"
import { Effect, Option, Schema, Stream } from "effect"
import { For, Reactive, Show, View, compose, withEffect, withEffectProps, withProps } from "spar"
import {
  catchUpTimeline,
  LevelPick,
  openFact,
  pickTimelineLevel,
  pauseTimeline,
  recordFact,
  setTimelineAgent,
  setTimelineSince,
  toggleTimelineKind
} from "../shell/Commands.ts"
import { define, noEvents } from "../shell/Component.ts"
import { currentSlice, entries } from "../shell/Derive.ts"
import type { LiveState } from "../shell/Live.ts"
import { reconnecting } from "../shell/Reconnect.ts"
import { Sdk } from "../shell/Sdk.ts"
import { Category, Since, agents, categoryOf, counts, labels, lines, waiting } from "../shell/TimelineRows.ts"
import type { Count, Level, Line } from "../shell/TimelineRows.ts"

const NoOptions = Schema.Struct({})

const watching = Effect.gen(function* () {
  const sdk = yield* Sdk
  yield* sdk.actions.call(WatchFacts, { filter: {} }).pipe(
    Stream.runForEach((fact) => sdk.commands.run(recordFact, { fact })),
    Effect.tapCause((cause) => Effect.logWarning("The timeline lost its feed, trying again", cause)),
    Effect.retry(reconnecting),
    Effect.ignore
  )
})

const everyone = ""

const sinceChoices = [
  { value: "hour", label: "Last hour" },
  { value: "today", label: "Today" },
  { value: "all", label: "All time" }
]

const clickable = (line: Line): boolean => line.fact.ref._tag !== "TicketRef" && line.fact.ref._tag !== "DocRef"

const lineKey = (line: Line): string =>
  `${categoryOf(line.fact)} ${clickable(line) ? "opens" : "stays"} ${line.fact.id}`

const keyParts = (key: string): { readonly category: Category; readonly opens: boolean; readonly id: string } => {
  const [category = "", opens = "", id = ""] = key.split(" ")
  return { category: Schema.decodeUnknownSync(Category)(category), opens: opens === "opens", id }
}

const Shape = View.make("TimelineShape", { category: Category }, ({ category }) => {
  if (category === "message") return <path d="M4 5h16v11H10l-6 4z" />
  if (category === "tool") return <path d="M5 7l5 5-5 5M12 17h7" />
  if (category === "code")
    return (
      <g>
        <circle cx="6" cy="6" r="2.5" />
        <circle cx="6" cy="18" r="2.5" />
        <circle cx="18" cy="18" r="2.5" />
        <path d="M6 8.5v7M18 15.5V10a3 3 0 0 0-3-3h-4" />
      </g>
    )
  if (category === "ci") return <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3" />
  if (category === "ask")
    return (
      <g>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6M12 17h.01" />
      </g>
    )
  if (category === "error") return <path d="M12 3l10 18H2zM12 10v5M12 18h.01" />
  if (category === "deploy") return <path d="M12 16V4M6 10l6-6 6 6M5 20h14" />
  return (
    <g>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M8 9h8M8 13h8M8 17h5" />
    </g>
  )
})

export const Icon = View.make("TimelineIcon", { category: Category }, ({ category }) => (
  <svg
    class="tl-icon"
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <Shape category={category} />
  </svg>
))

const actorText = (line: Line): string =>
  line.fact.actor._tag === "Node" ? line.fact.actor.node : line.fact.actor.name

const Row = View.make(
  "TimelineRow",
  { category: Category, line: Schema.Any },
  ({ category, line }: { readonly category: Category; readonly line: Reactive.Reactive<Line> }) => (
    <>
      <time class="tl-time">{Reactive.map(line, (now) => now.time)}</time>
      <Icon category={category} />
      <span class="tl-actor">{Reactive.map(line, actorText)}</span>
      <span class="tl-kind">{labels[category]}</span>
      <span class="tl-text">{Reactive.map(line, (now) => now.fact.text)}</span>
    </>
  )
)

const agentChoices = (state: LiveState) => [
  { value: everyone, label: "Everyone" },
  ...agents(state.facts).map((agent) => ({ value: agent, label: agent }))
]

const levelPicked = (level: Level): LevelPick => {
  if (level._tag === "OneGroup") return "group"
  if (level._tag === "OneAgent") return "agent"

  return "everything"
}

const groupChoice = (state: LiveState) =>
  Option.match(currentSlice(state), {
    onNone: () => [],
    onSome: (slice) => {
      const entry = entries(state).find((one) => one.slice.node === slice.node)
      return [{ value: "group", label: entry?.leader ?? slice.display }]
    }
  })

const levelChoices = (state: LiveState) => [
  { value: "everything", label: "Everything" },
  ...groupChoice(state),
  ...(state.viewer.agent === null ? [] : [{ value: "agent", label: state.viewer.agent }])
]

const waitingLabel = (state: LiveState): string => {
  const count = waiting(state.viewer.timeline, state.facts)
  return count === 1 ? "1 new" : `${count} new`
}

export const Timeline = define({
  name: "storm/timeline",
  options: NoOptions,
  publishes: noEvents,
  view: compose(
    withProps({ options: NoOptions }),
    withEffect(() => watching),
    withEffectProps(
      Effect.fnUntraced(function* () {
        const sdk = yield* Sdk
        return {
          lines: sdk.live.select((state) => lines(state.viewer.timeline, state.facts)),
          counts: sdk.live.select((state) => counts(state.viewer.timeline, state.facts)),
          kinds: sdk.live.select((state) => state.viewer.timeline.kinds),
          agentChoices: sdk.live.select(agentChoices),
          levelChoices: sdk.live.select(levelChoices),
          level: sdk.live.select((state) => levelPicked(state.viewer.timeline.level)),
          onLevel: (pick: string) =>
            sdk.commands.run(pickTimelineLevel, { pick: Schema.decodeUnknownSync(LevelPick)(pick) }),
          agent: sdk.live.select((state) => state.viewer.timeline.agent ?? everyone),
          since: sdk.live.select((state) => state.viewer.timeline.since),
          paused: sdk.live.select((state) => state.viewer.timeline.seen !== null),
          following: sdk.live.select((state) => state.viewer.timeline.seen === null),
          held: sdk.live.select((state) => waiting(state.viewer.timeline, state.facts) > 0),
          waitingLabel: sdk.live.select(waitingLabel),
          empty: sdk.live.select((state) => lines(state.viewer.timeline, state.facts).length === 0),
          onKind: (kind: Category) => sdk.commands.run(toggleTimelineKind, { kind }),
          onAgent: (agent: string) => sdk.commands.run(setTimelineAgent, { agent: agent === everyone ? null : agent }),
          onSince: (since: string) =>
            sdk.commands.run(setTimelineSince, { since: Schema.decodeUnknownSync(Since)(since) }),
          pause: (paused: boolean) => sdk.commands.run(pauseTimeline, { paused }),
          onCatchUp: sdk.commands.run(catchUpTimeline, {}),
          onOpen: (fact: string) => sdk.commands.run(openFact, { fact: FactId.make(fact) })
        }
      })
    )
  )((props) => (
    <section class="stage-area timeline" aria-label="Timeline">
      <h2>Timeline</h2>
      <div class="tl-filters">
        <FilterChips label="Level" choices={props.levelChoices} current={props.level} onPick={props.onLevel} />
        <div class="tl-kinds" role="group" aria-label="Kinds">
          <For each={props.counts} by={(count: Count) => count.category}>
            {(count, key) => (
              <button
                type="button"
                class="tl-chip"
                data-kind={key}
                aria-pressed={Reactive.map(props.kinds, (now) =>
                  String(now.includes(Schema.decodeUnknownSync(Category)(key)))
                )}
                onClick={props.onKind(Schema.decodeUnknownSync(Category)(key))}
              >
                <Icon category={Schema.decodeUnknownSync(Category)(key)} />
                {Reactive.map(count, (now) => now.label)}
              </button>
            )}
          </For>
        </div>
        <FilterChips label="Agent" choices={props.agentChoices} current={props.agent} onPick={props.onAgent} />
        <FilterChips
          label="Time"
          choices={Reactive.succeed(sinceChoices)}
          current={props.since}
          onPick={props.onSince}
        />
        <Show when={props.following}>
          <button type="button" class="tl-follow" onClick={props.pause(true)}>
            Pause
          </button>
        </Show>
        <Show when={props.paused}>
          <button type="button" class="tl-follow" onClick={props.pause(false)}>
            Follow live
          </button>
        </Show>
      </div>
      <Show when={props.held}>
        <button type="button" class="tl-pill" onClick={props.onCatchUp}>
          {props.waitingLabel}
        </button>
      </Show>
      <Show when={props.empty}>
        <p class="muted">Nothing has happened that matches these filters.</p>
      </Show>
      <ol class="tl-rows" aria-label="Facts">
        <For each={props.lines} by={lineKey}>
          {(line, key) => (
            <li class="tl-line" data-kind={keyParts(key).category}>
              <Show when={Reactive.map(line, (now) => now.day !== null)}>
                <h3 class="tl-day">{Reactive.map(line, (now) => now.day ?? "")}</h3>
              </Show>
              <Show when={Reactive.succeed(keyParts(key).opens)}>
                <button type="button" class="tl-row" onClick={props.onOpen(keyParts(key).id)}>
                  <Row category={keyParts(key).category} line={line} />
                </button>
              </Show>
              <Show when={Reactive.succeed(!keyParts(key).opens)}>
                <div class="tl-row">
                  <Row category={keyParts(key).category} line={line} />
                </div>
              </Show>
            </li>
          )}
        </For>
      </ol>
    </section>
  ))
})
