import { Ref } from "@storm/kernel/Ref.ts"
import { Actor } from "@storm/kernel/Actor.ts"
import { FilterChips } from "@storm/design-system/components/FilterChips.ts"
import type { Choice } from "@storm/design-system/components/FilterChips.ts"
import { flag } from "@storm/design-system/aria.ts"
import { EventKind } from "@storm/graph/Events.ts"
import { taxonomyOf } from "@storm/graph/Taxonomy.ts"
import { EventId } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { Option, Schema, Stream } from "effect"
import { Mount } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  catchUpTimeline,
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
import type { LevelPick } from "../shell/Commands.ts"
import { Placed, register } from "../shell/Component.ts"
import { currentSlice, entries } from "../shell/Derive.ts"
import { LiveRead } from "../shell/Live.ts"
import type { LiveState } from "../shell/Live.ts"
import { Asking, ask, ran, whileShown } from "../shell/Run.ts"
import { Older, atStart } from "../shell/TimelineFeed.ts"
import { Level, actors, counts, lines, markChoices, pendingMarksIn, shownName, waiting } from "../shell/TimelineRows.ts"
import type { Count, Line, Since } from "../shell/TimelineRows.ts"
import { Icon } from "./Icon.ts"

type H = Html.H<Asking>

const nearEnd = 400

const nearBottom = (element: HTMLElement): boolean =>
  element.scrollTop + element.clientHeight >= element.scrollHeight - nearEnd

const everyone = ""

const sinceChoices: ReadonlyArray<Choice<Since>> = [
  { value: "hour", label: "Last hour" },
  { value: "today", label: "Today" },
  { value: "all", label: "All time" }
]

const clickable = (line: Line): boolean => !Ref.isAnyOf(["TicketRef", "DocRef"])(line.fact.ref)

const considered = (line: Line): string => `Considered: ${(line.fact.event?.alternatives ?? []).join("; ")}`

const actorText = (line: Line): string =>
  Actor.isAnyOf(["Node"])(line.fact.actor) ? line.fact.actor.node : line.fact.actor.name

const whoChoices = (state: LiveState): ReadonlyArray<Choice> => [
  { value: everyone, label: "Everyone" },
  ...actors(state.feed, state.graph).map((actor) => ({ value: actor, label: shownName(state.graph, actor) }))
]

const levelPicked = (level: Level): LevelPick => {
  if (Level.isAnyOf(["OneGroup"])(level)) return "group"

  if (Level.isAnyOf(["OneAgent"])(level)) return "agent"

  return "everything"
}

const groupChoice = (state: LiveState): ReadonlyArray<Choice<LevelPick>> =>
  Option.match(currentSlice(state), {
    onNone: () => [],
    onSome: (slice) => {
      const entry = entries(state).find((one) => one.slice.node === slice.node)

      return [{ value: "group", label: entry?.leader ?? slice.display }]
    }
  })

const levelChoices = (state: LiveState): ReadonlyArray<Choice<LevelPick>> => [
  { value: "everything", label: "Everything" },
  ...groupChoice(state),
  ...(state.viewer.agent === null ? [] : [{ value: "agent" as const, label: state.viewer.agent }])
]

const waitingLabel = (state: LiveState): string => {
  const count = waiting(state.feed)

  return count === 1 ? "1 new" : `${count} new`
}

const NearEnd = Mount.makeStream("NearEnd", {}, (node: HTMLElement) =>
  Stream.fromEventListener(node, "scroll").pipe(
    Stream.filter(() => nearBottom(node)),
    Stream.map(() => ask(loadOlderTimeline, {}))
  )
)

const chip = (h: H, { pressed, onClick }: { readonly pressed: boolean; readonly onClick: Asking }) =>
  h.button.attrs({ type: "button", class: "tl-chip", "aria-pressed": flag(pressed) }).on("click", onClick)

const KindChip = (h: H, { count, kinds }: { readonly count: Count; readonly kinds: ReadonlyArray<string> }) =>
  chip(h, { pressed: kinds.includes(count.category), onClick: ask(toggleTimelineKind, { kind: count.category }) })
    .key(count.category)
    .attrs({ "data-kind": count.category, "data-icon": count.icon })
    .children(Icon(h, { icon: count.icon }), count.label)

const Kinds = (h: H, state: LiveState) =>
  h.div
    .class("tl-kinds")
    .attrs({ role: "group", "aria-label": "Kinds" })
    .children(
      counts(state.viewer.timeline, state.feed, taxonomyOf(state.graph)).map((count) =>
        KindChip(h, { count, kinds: state.viewer.timeline.kinds })
      )
    )

const MarkFilter = (h: H, state: LiveState) => {
  const shown = state.viewer.timeline.marks ?? []

  return h.div
    .class("tl-kinds")
    .attrs({ role: "group", "aria-label": "Marks" })
    .children(
      markChoices(state.viewer.timeline, taxonomyOf(state.graph)).map((mark) =>
        chip(h, { pressed: shown.includes(mark), onClick: ask(toggleTimelineMark, { mark }) })
          .key(mark)
          .children(mark)
      )
    )
}

const Decisions = (h: H, state: LiveState) => {
  const deciding = state.viewer.timeline.marks !== null
  const toggle = chip(h, { pressed: deciding, onClick: ask(showDecisions, { shown: !deciding }) }).children("Decisions")

  return deciding ? [toggle, MarkFilter(h, state)] : [toggle]
}

const Follow = (h: H, following: boolean) =>
  h.button
    .attrs({ type: "button", class: "tl-follow" })
    .on("click", ask(pauseTimeline, { paused: following }))
    .children(following ? "Pause" : "Follow live")

const agentPicked = (agent: string): Asking => ask(setTimelineAgent, { agent: agent === everyone ? null : agent })

const Filters = (h: H, state: LiveState) =>
  h.div.class("tl-filters").children(
    FilterChips(h, {
      label: "Level",
      choices: levelChoices(state),
      current: levelPicked(state.viewer.timeline.level),
      onPick: (pick) => ask(pickTimelineLevel, { pick })
    }),
    Kinds(h, state),
    Decisions(h, state),
    FilterChips(h, {
      label: "Who",
      choices: whoChoices(state),
      current: state.viewer.timeline.agent ?? everyone,
      onPick: agentPicked
    }),
    FilterChips(h, {
      label: "Time",
      choices: sinceChoices,
      current: state.viewer.timeline.since,
      onPick: (since) => ask(setTimelineSince, { since })
    }),
    Follow(h, state.viewer.timeline.seen === null)
  )

const Row = (h: H, line: Line) => [
  h.time.class("tl-time").children(line.time),
  Icon(h, { icon: line.icon }),
  h.span.class("tl-actor").children(actorText(line)),
  h.span.class("tl-kind").children(line.label),
  h.span.class("tl-text").children(line.fact.text)
]

const RowBody = (h: H, line: Line) =>
  clickable(line)
    ? h.button
        .attrs({ type: "button", class: "tl-row" })
        .on("click", ask(openFact, { fact: line.fact.id }))
        .children(Row(h, line))
    : h.div.class("tl-row").children(Row(h, line))

const markOf = (line: Line, mark: string): Asking =>
  ask(markEvent, {
    event: EventId.make(line.fact.event?.id ?? ""),
    kind: EventKind.make(line.category),
    mark: Mark.make(mark)
  })

const MarkButton = (h: H, { line, mark }: { readonly line: Line; readonly mark: string }) =>
  chip(h, { pressed: line.mark === mark, onClick: markOf(line, mark) })
    .key(mark)
    .attr("aria-busy", flag(line.pending && line.mark === mark))
    .children(mark)

const EventDetail = (h: H, line: Line) => {
  const event = line.fact.event

  if (event === undefined) return null

  return h.div.class("tl-event").children(
    event.why === undefined ? null : h.p.class("tl-why").children(`Why: ${event.why}`),
    (event.alternatives ?? []).length > 0 ? h.p.class("tl-why").children(considered(line)) : null,
    h.div
      .class("tl-marks")
      .attrs({ role: "group", "aria-label": `Mark ${line.category}` })
      .children(line.marks.map((mark) => MarkButton(h, { line, mark })))
  )
}

const lineKey = (line: Line): string =>
  `${line.category} ${clickable(line) ? "opens" : "stays"} ${line.fact.id} ${line.fact.event?.id ?? "-"}`

const LineItem = (h: H, line: Line) =>
  h.li
    .key(lineKey(line))
    .attrs({ class: "tl-line", "data-kind": line.category, "data-icon": line.icon })
    .children(
      line.day === null ? null : h.h3.class("tl-day").children(line.day),
      RowBody(h, line),
      EventDetail(h, line)
    )

const Rows = (h: H, state: LiveState) => {
  const shown = lines(state.feed, taxonomyOf(state.graph), pendingMarksIn(state.outbox))

  return [
    shown.length === 0 ? h.p.class("muted").children("Nothing has happened that matches these filters.") : null,
    h.ol
      .class("tl-rows")
      .attr("aria-label", "Facts")
      .children(shown.map((line) => LineItem(h, line)))
  ]
}

const loadingOlder = (state: LiveState): boolean => state.feed.loading && Older.isAnyOf(["More"])(state.feed.older)

const Ends = (h: H, state: LiveState) => [
  loadingOlder(state) ? h.p.class("tl-older").attr("role", "status").children("Loading older events") : null,
  atStart(state.feed) ? h.p.class("tl-start muted").children("Start of the Timeline") : null
]

const CatchUp = (h: H, state: LiveState) =>
  waiting(state.feed) > 0
    ? h.button
        .attrs({ type: "button", class: "tl-pill" })
        .on("click", ask(catchUpTimeline, {}))
        .children(waitingLabel(state))
    : null

export const Timeline = Html.component({
  name: "Timeline",
  props: Placed,
  model: Schema.Null,
  message: Asking,
  reads: { live: LiveRead }
}).make({
  init: () => null,
  update: { Asked: ($, request) => $.run(ran(request)) },
  subscriptions: () => [whileShown("FollowTimeline", followTimeline.run({}))],
  view: (h) => {
    const state = h.reads.live

    return h.section
      .class("stage-area timeline")
      .attr("aria-label", "Timeline")
      .onMount(NearEnd())
      .children(
        h.h2.children("Timeline"),
        Filters(h, state),
        CatchUp(h, state),
        h.p
          .class("tl-notice")
          .attr("role", "status")
          .children(state.viewer.timeline.notice ?? ""),
        Rows(h, state),
        Ends(h, state)
      )
  }
})

export const timeline = register("storm/timeline", Timeline)
