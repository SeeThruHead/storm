import { Ref } from "@storm/kernel/Ref.ts"
import { Actor } from "@storm/kernel/Actor.ts"
import { FilterChips } from "@storm/design-system/components/FilterChips.tsx"
import { EventKind, IconName } from "@storm/graph/Events.ts"
import { taxonomyOf } from "@storm/graph/Taxonomy.ts"
import { EventId, FactId } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"

import { Effect, Option, Schema } from "effect"
import { Props, View } from "spar"
import {
  catchUpTimeline,
  LevelPick,
  markEvent,
  openFact,
  pickTimelineLevel,
  pauseTimeline,
  followTimeline,
  loadOlderTimeline,
  setTimelineAgent,
  setTimelineSince,
  showDecisions,
  toggleTimelineKind,
  toggleTimelineMark
} from "../shell/Commands.ts"
import { define, noEvents } from "../shell/Component.ts"
import { currentSlice, entries } from "../shell/Derive.ts"
import type { LiveState } from "../shell/Live.ts"

import { Sdk } from "../shell/Sdk.ts"
import { Older, atStart } from "../shell/TimelineFeed.ts"
import {
  Category,
  Level,
  Since,
  actors,
  counts,
  lines,
  markChoices,
  pendingMarksIn,
  shownName,
  waiting
} from "../shell/TimelineRows.ts"
import type { Line } from "../shell/TimelineRows.ts"

const NoOptions = Schema.Struct({})

const nearEnd = 400

const nearBottom = (element: HTMLElement): boolean =>
  element.scrollTop + element.clientHeight >= element.scrollHeight - nearEnd

const everyone = ""

const sinceChoices = [
  { value: "hour", label: "Last hour" },
  { value: "today", label: "Today" },
  { value: "all", label: "All time" }
]

const clickable = (line: Line): boolean => !Ref.isAnyOf(["TicketRef", "DocRef"])(line.fact.ref)

const considered = (line: Line): string => `Considered: ${(line.fact.event?.alternatives ?? []).join("; ")}`

export const Icon = Props.view({ icon: IconName })(({ icon }) => (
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
    {icon === "speech" && <path d="M4 5h16v11H10l-6 4z" />}
    {icon === "prompt" && <path d="M5 7l5 5-5 5M12 17h7" />}
    {icon === "branch" ? (
      <g>
        <circle cx="6" cy="6" r="2.5" />
        <circle cx="6" cy="18" r="2.5" />
        <circle cx="18" cy="18" r="2.5" />
        <path d="M6 8.5v7M18 15.5V10a3 3 0 0 0-3-3h-4" />
      </g>
    ) : null}
    {icon === "flask" && <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3" />}
    {icon === "question" ? (
      <g>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6M12 17h.01" />
      </g>
    ) : null}
    {icon === "alert" && <path d="M12 3l10 18H2zM12 10v5M12 18h.01" />}
    {icon === "rocket" && <path d="M12 16V4M6 10l6-6 6 6M5 20h14" />}
    {icon === "page" ? (
      <g>
        <rect x="4" y="4" width="16" height="16" rx="2" />
        <path d="M8 9h8M8 13h8M8 17h5" />
      </g>
    ) : null}
  </svg>
))

const actorText = (line: Line): string =>
  Actor.isAnyOf(["Node"])(line.fact.actor) ? line.fact.actor.node : line.fact.actor.name

const Row = (props: { readonly line: Line }) => (
  <>
    <time class="tl-time">{props.line.time}</time>
    <Icon icon={props.line.icon} />
    <span class="tl-actor">{actorText(props.line)}</span>
    <span class="tl-kind">{props.line.label}</span>
    <span class="tl-text">{props.line.fact.text}</span>
  </>
)

const whoChoices = (state: LiveState) => [
  { value: everyone, label: "Everyone" },
  ...actors(state.feed, state.graph).map((actor) => ({ value: actor, label: shownName(state.graph, actor) }))
]

const levelPicked = (level: Level): LevelPick => {
  if (Level.isAnyOf(["OneGroup"])(level)) return "group"

  if (Level.isAnyOf(["OneAgent"])(level)) return "agent"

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
  const count = waiting(state.feed)

  return count === 1 ? "1 new" : `${count} new`
}

export const Timeline = define({
  name: "storm/timeline",
  options: NoOptions,
  publishes: noEvents,
  view: Effect.fn("Timeline")(
    function* (_props: { readonly options: typeof NoOptions.Type }) {
      const sdk = yield* Sdk
      yield* Effect.forkScoped(sdk.commands.run(followTimeline, {}))

      return {
        lines: sdk.live.select((state) => lines(state.feed, taxonomyOf(state.graph), pendingMarksIn(state.outbox))),
        counts: sdk.live.select((state) => counts(state.viewer.timeline, state.feed, taxonomyOf(state.graph))),
        kinds: sdk.live.select((state) => state.viewer.timeline.kinds),
        deciding: sdk.live.select((state) => state.viewer.timeline.marks !== null),
        markChoices: sdk.live.select((state) => markChoices(state.viewer.timeline, taxonomyOf(state.graph))),
        markFilter: sdk.live.select((state) => state.viewer.timeline.marks ?? []),
        onDecisions: (shown: boolean) => sdk.commands.run(showDecisions, { shown }),
        onMarkFilter: (mark: string) => sdk.commands.run(toggleTimelineMark, { mark }),
        onMark: (event: string, kind: string, mark: string) =>
          sdk.commands.run(markEvent, {
            event: EventId.make(event),
            kind: EventKind.make(kind),
            mark: Mark.make(mark)
          }),
        whoChoices: sdk.live.select(whoChoices),
        levelChoices: sdk.live.select(levelChoices),
        level: sdk.live.select((state) => levelPicked(state.viewer.timeline.level)),
        onLevel: (pick: string) =>
          sdk.commands.run(pickTimelineLevel, { pick: Schema.decodeUnknownSync(LevelPick)(pick) }),
        agent: sdk.live.select((state) => state.viewer.timeline.agent ?? everyone),
        since: sdk.live.select((state) => state.viewer.timeline.since),
        following: sdk.live.select((state) => state.viewer.timeline.seen === null),
        held: sdk.live.select((state) => waiting(state.feed) > 0),
        loadingOlder: sdk.live.select((state) => state.feed.loading && Older.isAnyOf(["More"])(state.feed.older)),
        atStart: sdk.live.select((state) => atStart(state.feed)),
        onScroll: (event: Event & { readonly currentTarget: HTMLElement }) =>
          nearBottom(event.currentTarget) ? sdk.commands.run(loadOlderTimeline, {}) : Effect.void,
        notice: sdk.live.select((state) => state.viewer.timeline.notice ?? ""),
        waitingLabel: sdk.live.select(waitingLabel),
        onKind: (kind: Category) => sdk.commands.run(toggleTimelineKind, { kind }),
        onAgent: (agent: string) => sdk.commands.run(setTimelineAgent, { agent: agent === everyone ? null : agent }),
        onSince: (since: string) =>
          sdk.commands.run(setTimelineSince, { since: Schema.decodeUnknownSync(Since)(since) }),
        pause: (paused: boolean) => sdk.commands.run(pauseTimeline, { paused }),
        onCatchUp: sdk.commands.run(catchUpTimeline, {}),
        onOpen: (fact: FactId) => sdk.commands.run(openFact, { fact })
      }
    },
    Effect.map(
      View.of((props) => (
        <section class="stage-area timeline" aria-label="Timeline" onScroll={props.onScroll}>
          <h2>Timeline</h2>
          <div class="tl-filters">
            <FilterChips label="Level" choices={props.levelChoices} current={props.level} onPick={props.onLevel} />
            <div class="tl-kinds" role="group" aria-label="Kinds">
              {props.counts.map((count) => (
                <button
                  key={count.category}
                  type="button"
                  class="tl-chip"
                  data-kind={count.category}
                  data-icon={count.icon}
                  aria-pressed={String(props.kinds.includes(count.category))}
                  onClick={props.onKind(count.category)}
                >
                  <Icon icon={count.icon} />
                  {count.label}
                </button>
              ))}
            </div>
            {props.deciding ? (
              <>
                <button type="button" class="tl-chip" aria-pressed="true" onClick={props.onDecisions(false)}>
                  Decisions
                </button>
                <div class="tl-kinds" role="group" aria-label="Marks">
                  {props.markChoices.map((mark) => (
                    <button
                      key={mark}
                      type="button"
                      class="tl-chip"
                      aria-pressed={String(props.markFilter.includes(mark))}
                      onClick={props.onMarkFilter(mark)}
                    >
                      {mark}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <button type="button" class="tl-chip" aria-pressed="false" onClick={props.onDecisions(true)}>
                Decisions
              </button>
            )}
            <FilterChips label="Who" choices={props.whoChoices} current={props.agent} onPick={props.onAgent} />
            <FilterChips label="Time" choices={sinceChoices} current={props.since} onPick={props.onSince} />
            {props.following ? (
              <button type="button" class="tl-follow" onClick={props.pause(true)}>
                Pause
              </button>
            ) : (
              <button type="button" class="tl-follow" onClick={props.pause(false)}>
                Follow live
              </button>
            )}
          </div>
          {props.held ? (
            <button type="button" class="tl-pill" onClick={props.onCatchUp}>
              {props.waitingLabel}
            </button>
          ) : null}
          <p class="tl-notice" role="status">
            {props.notice}
          </p>
          {props.lines.length === 0 ? <p class="muted">Nothing has happened that matches these filters.</p> : null}
          <ol class="tl-rows" aria-label="Facts">
            {props.lines.map((line) => (
              <li
                key={`${line.category} ${clickable(line) ? "opens" : "stays"} ${line.fact.id} ${line.fact.event?.id ?? "-"}`}
                class="tl-line"
                data-kind={line.category}
                data-icon={line.icon}
              >
                {line.day === null ? null : <h3 class="tl-day">{line.day}</h3>}
                {clickable(line) ? (
                  <button type="button" class="tl-row" onClick={props.onOpen(line.fact.id)}>
                    <Row line={line} />
                  </button>
                ) : (
                  <div class="tl-row">
                    <Row line={line} />
                  </div>
                )}
                {line.fact.event === undefined ? null : (
                  <div class="tl-event">
                    {line.fact.event.why === undefined ? null : <p class="tl-why">{`Why: ${line.fact.event.why}`}</p>}
                    {(line.fact.event.alternatives ?? []).length > 0 ? <p class="tl-why">{considered(line)}</p> : null}
                    <div class="tl-marks" role="group" aria-label={`Mark ${line.category}`}>
                      {line.marks.map((mark) => (
                        <button
                          key={mark}
                          type="button"
                          class="tl-chip"
                          aria-pressed={String(line.mark === mark)}
                          aria-busy={String(line.pending && line.mark === mark)}
                          onClick={props.onMark(line.fact.event?.id ?? "", line.category, mark)}
                        >
                          {mark}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ol>
          {props.loadingOlder ? (
            <p class="tl-older" role="status">
              Loading older events
            </p>
          ) : null}
          {props.atStart ? <p class="tl-start muted">Start of the Timeline</p> : null}
        </section>
      ))
    )
  )
})
