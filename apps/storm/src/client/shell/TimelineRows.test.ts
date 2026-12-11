import { Actor } from "@storm/kernel/Actor.ts"
import { assert, describe, it } from "@effect/vitest"
import { Definition } from "@storm/graph/Definition.ts"
import type { KindEntry } from "@storm/graph/Events.ts"
import { EventKind, KindName, storedCategories } from "@storm/graph/Events.ts"
import { overlapOf, taxonomyOf } from "@storm/graph/Taxonomy.ts"
import { ActionKey, EventId, FactId, MarkId, NodeName } from "@storm/kernel/Ids.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { EventKindName, FactKind } from "@storm/timeline/Fact.ts"
import type { Fact } from "@storm/timeline/Fact.ts"
import { DateTime, Option, Schema } from "effect"
import { newestFirst } from "@storm/timeline/Fact.ts"
import { FactSeq } from "@storm/timeline/Fact.ts"
import { countsOf, latestMarks, withMark } from "@storm/timeline/Paging.ts"
import {
  Category,
  actors,
  pendingMarksIn,
  counts,
  decisions,
  everything,
  filterFor,
  lines,
  markChoices,
  waiting
} from "./TimelineRows.ts"
import type { Line, PendingMarks, Reading } from "./TimelineRows.ts"
import { arrived, belongs, caughtUp, fromFor, opened, paged } from "./TimelineFeed.ts"
import type { Feed } from "./TimelineFeed.ts"
import type { ItemState, Pending } from "./Outbox.ts"

const ids = [
  "018f0000-0000-7000-8000-000000000001",
  "018f0000-0000-7000-8000-000000000002",
  "018f0000-0000-7000-8000-000000000003",
  "018f0000-0000-7000-8000-000000000004",
  "018f0000-0000-7000-8000-000000000005",
  "018f0000-0000-7000-8000-000000000006"
]

const fact = (index: number, kind: FactKind, actor: string, at: string): Fact => ({
  id: FactId.make(ids[index] ?? ""),
  at: DateTime.makeUnsafe(at),
  slice: NodeName.make("storm"),
  actor: { _tag: "Node", node: NodeName.make(actor) },
  kind,
  text: `${actor} ${kind} ${index}`,
  ref: { _tag: "RoomRef", slice: NodeName.make("storm") }
})

const facts: ReadonlyArray<Fact> = [
  fact(0, "message", "storm-pm", "2026-12-05T23:30:00Z"),
  fact(1, "queue", "storm-queue", "2026-12-06T09:00:00Z"),
  fact(2, "message", "storm-lead", "2026-12-06T09:30:00Z"),
  fact(3, "error", "storm-pm", "2026-12-06T10:15:00Z")
]

const texts = (shown: ReadonlyArray<{ readonly fact: Fact }>) => shown.map((line) => line.fact.text)

const riskOf = (shown: ReadonlyArray<Line>) => shown.find((line) => line.fact.text === "risk 1")

const stored = storedCategories

const graphWith = (events: Definition["events"]): Definition =>
  Schema.decodeSync(Definition)({
    nodes: { "storm-pm": { _tag: "Agent", role: "PM" } },
    edges: [],
    ...(events === undefined ? {} : { events })
  })

const numbered = (all: ReadonlyArray<Fact>): ReadonlyArray<Fact> =>
  all.map((one, index) => ({ ...one, seq: FactSeq.make(index + 1) }))

const fedWith = (reading: Reading, all: ReadonlyArray<Fact>, taxonomy: ReadonlyArray<KindEntry>): Feed => {
  const filter = filterFor(reading, taxonomy)
  const logged = numbered(all)
  const marked = logged.map(withMark(latestMarks(logged)))

  const page = {
    facts: newestFirst(marked.filter(belongs(filter))),
    counts: countsOf(logged),
    countedTo: FactSeq.make(logged.length)
  }

  return paged(opened(filter), filter, page)
}

const linesOf = (
  reading: Reading,
  all: ReadonlyArray<Fact>,
  taxonomy: ReadonlyArray<KindEntry>,
  pending: PendingMarks = {}
): ReadonlyArray<Line> => lines(fedWith(reading, all, taxonomy), taxonomy, pending)

const countsFor = (reading: Reading, all: ReadonlyArray<Fact>, taxonomy: ReadonlyArray<KindEntry>) =>
  counts(reading, fedWith(reading, all, taxonomy), taxonomy)

describe("timeline rows", () => {
  it("shows every fact newest first, with a day heading where the day changes", () => {
    const shown = linesOf(everything, facts, stored)
    assert.deepStrictEqual(texts(shown), [
      "storm-pm error 3",
      "storm-lead message 2",
      "storm-queue queue 1",
      "storm-pm message 0"
    ])
    assert.deepStrictEqual(
      shown.map((line) => line.day),
      ["2026-12-06", null, null, "2026-12-05"]
    )
  })

  it("narrows to the picked kinds and agent, and counts kinds within the agent and time", () => {
    const reading = { ...everything, kinds: [Category.make("message")], agent: "storm-pm" }
    assert.deepStrictEqual(texts(linesOf(reading, facts, stored)), ["storm-pm message 0"])
    assert.deepStrictEqual(
      countsFor(reading, facts, stored)
        .filter((count) => count.label.endsWith(" 1"))
        .map((count) => count.category),
      ["message", "error"]
    )
  })

  it("cuts Last hour at the quarter hour before, and Today at midnight UTC, from the moment each is chosen", () => {
    const now = DateTime.makeUnsafe("2026-12-06T10:52:00Z")
    const hour = Option.getOrNull(fromFor("hour", now))
    const reading = { ...everything, since: "hour" as const, from: hour }

    assert.deepStrictEqual(hour, DateTime.makeUnsafe("2026-12-06T09:45:00Z"))
    assert.deepStrictEqual(Option.getOrNull(fromFor("today", now)), DateTime.makeUnsafe("2026-12-06T00:00:00Z"))
    assert.isTrue(Option.isNone(fromFor("all", now)))
    assert.deepStrictEqual(texts(linesOf(reading, facts, stored)), ["storm-pm error 3"])
    assert.deepStrictEqual(
      countsFor(reading, facts, stored)
        .filter((count) => !count.label.endsWith(" 0"))
        .map((count) => count.label),
      ["Error 1"]
    )
  })

  it("holds facts that arrive while paused behind a count, until caught up", () => {
    const [, , third, fourth] = numbered(facts)

    const pausedWith = (reading: Reading) =>
      [third, fourth].reduce(
        (feed, one) => (one === undefined ? feed : arrived(feed, one, true)),
        fedWith(reading, facts.slice(0, 2), stored)
      )

    const paused = pausedWith(everything)

    assert.deepStrictEqual(texts(lines(paused, stored)), ["storm-queue queue 1", "storm-pm message 0"])
    assert.strictEqual(waiting(paused), 2)
    assert.strictEqual(waiting(pausedWith({ ...everything, agent: "storm-lead" })), 1)
    assert.strictEqual(lines(caughtUp(paused), stored).length, 4)
    assert.strictEqual(waiting(caughtUp(paused)), 0)
  })

  it("keeps a fact once however often it arrives, and counts it once", () => {
    const [, , , last] = numbered(facts)
    const once = fedWith(everything, facts.slice(0, 3), stored)
    const twice = [last, last].reduce((feed, one) => (one === undefined ? feed : arrived(feed, one, false)), once)

    assert.strictEqual(twice.rows.length, facts.length)
    assert.deepStrictEqual(
      countsFor(everything, facts, stored).map((count) => count.label),
      counts(everything, twice, stored).map((count) => count.label)
    )
  })

  const taxonomy: ReadonlyArray<KindEntry> = [
    ...stored,
    {
      kind: KindName.make("decision"),
      label: "Decision",
      description: "",
      marks: [Mark.make("fine"), Mark.make("question"), Mark.make("terrible")]
    },
    {
      kind: KindName.make("risk"),
      label: "Risk",
      description: "",
      marks: [Mark.make("watching"), Mark.make("handled")]
    }
  ]

  const eventIds = ["018f0000-0000-7000-8000-0000000000e1", "018f0000-0000-7000-8000-0000000000e2"]

  const event = (index: number, kind: string, at: string): Fact => ({
    ...fact(index, "other", "storm-pm", at),
    kind: EventKindName.make(kind),
    text: `${kind} ${index}`,
    event: { id: EventId.make(eventIds[index] ?? ""), why: "because" }
  })

  const mark = (index: number, on: number, kind: string, chosen: string, at: string): Fact => ({
    ...fact(index, "mark", "shane", at),
    kind: "mark",
    text: `marked ${chosen}`,
    marked: { event: EventId.make(eventIds[on] ?? ""), kind: EventKindName.make(kind), mark: Mark.make(chosen) }
  })

  const decided = [
    event(0, "decision", "2026-12-06T09:00:00Z"),
    event(1, "risk", "2026-12-06T09:01:00Z"),
    mark(2, 0, "decision", "fine", "2026-12-06T09:02:00Z"),
    mark(3, 0, "decision", "terrible", "2026-12-06T09:03:00Z")
  ]

  it("gives every kind in the graph's taxonomy its own filter, with its label, after the built-in ones", () => {
    const shown = countsFor(everything, decided, taxonomy)
    assert.deepStrictEqual(
      shown.slice(-2).map((count) => count.label),
      ["Decision 3", "Risk 1"]
    )
    assert.deepStrictEqual(texts(linesOf({ ...everything, kinds: [EventKindName.make("risk")] }, decided, taxonomy)), [
      "risk 1"
    ])
  })

  it("shows an event's latest mark and the marks its own kind declares", () => {
    const shown = linesOf(everything, decided, taxonomy)
    const decision = shown.find((line) => line.fact.text === "decision 0")
    const risk = shown.find((line) => line.fact.text === "risk 1")

    assert.strictEqual(decision?.mark, "terrible")
    assert.deepStrictEqual(decision?.marks, ["fine", "question", "terrible"])
    assert.strictEqual(risk?.mark, "unmarked")
    assert.deepStrictEqual(risk?.marks, ["watching", "handled"])
  })

  it("shows a mark Shane made as pending while the outbox is sending it, and as saved once it has gone", () => {
    const id = MarkId.make("018f0000-0000-7000-8000-0000000000f1")

    const marking = (state: ItemState): Pending => ({
      key: ActionKey.make("018f0000-0000-7000-8000-0000000000f2"),
      actor: owner,
      made: DateTime.makeUnsafe("2026-12-06T09:05:00Z"),
      state,
      action: {
        _tag: "MarkEvent",
        payload: {
          event: EventId.make(eventIds[1] ?? ""),
          kind: EventKind.make("risk"),
          mark: Mark.make("handled"),
          id
        }
      }
    })

    const echoed: Fact = {
      ...mark(4, 1, "risk", "handled", "2026-12-06T09:05:00Z"),
      marked: {
        event: EventId.make(eventIds[1] ?? ""),
        kind: EventKindName.make("risk"),
        mark: Mark.make("handled"),
        id
      }
    }

    const sending = riskOf(linesOf(everything, decided, taxonomy, pendingMarksIn([marking({ _tag: "Sending" })])))

    const failed = riskOf(
      linesOf(everything, decided, taxonomy, pendingMarksIn([marking({ _tag: "Failed", reason: "no" })]))
    )

    const saved = riskOf(linesOf(everything, [...decided, echoed], taxonomy, pendingMarksIn([])))

    assert.deepStrictEqual([sending?.mark, sending?.pending], ["handled", true])
    assert.deepStrictEqual([failed?.mark, failed?.pending], ["unmarked", false])
    assert.deepStrictEqual([saved?.mark, saved?.pending], ["handled", false])
  })

  it("lists in the Decisions preset only decisions that are unmarked, questioned or terrible, by their latest mark", () => {
    const fineLast = [...decided, mark(3, 0, "decision", "fine", "2026-12-06T09:04:00Z")]

    assert.deepStrictEqual(texts(linesOf(decisions, decided, taxonomy)), ["decision 0"])
    assert.deepStrictEqual(linesOf(decisions, fineLast, taxonomy), [])
    assert.deepStrictEqual(markChoices(decisions, taxonomy), ["unmarked", "fine", "question", "terrible"])
  })
})

describe("timeline levels", () => {
  const groups = ["storm", "homelab"]
  const senders = ["storm-pm", "storm-lead", "homelab-keeper"]

  const many: ReadonlyArray<Fact> = ids.flatMap((id, index) =>
    senders.map((actor, at) => ({
      ...fact(index, "message", actor, `2026-12-06T0${at}:${10 + index}:00Z`),
      id: FactId.make(`${id.slice(0, -2)}${index}${at}`),
      slice: NodeName.make(groups[at % 2] ?? "storm")
    }))
  )

  it("everything shows every fact, one group only that group's, one agent only what that agent did", () => {
    const shownAt = (level: Reading["level"]) => linesOf({ ...everything, level }, many, []).map((line) => line.fact)

    assert.strictEqual(shownAt({ _tag: "Everything" }).length, many.length)
    assert.isTrue(
      shownAt({ _tag: "OneGroup", group: NodeName.make("homelab") }).every((one) => one.slice === "homelab")
    )
    assert.strictEqual(
      shownAt({ _tag: "OneGroup", group: NodeName.make("homelab") }).length,
      many.filter((one) => one.slice === "homelab").length
    )
    assert.isTrue(
      shownAt({ _tag: "OneAgent", agent: NodeName.make("storm-lead") }).every(
        (one) => Actor.isAnyOf(["Node"])(one.actor) && one.actor.node === "storm-lead"
      )
    )
    assert.strictEqual(shownAt({ _tag: "OneAgent", agent: NodeName.make("storm-lead") }).length, ids.length)
  })
})

const withTeam = Schema.decodeSync(Definition)({
  nodes: {
    storm: { _tag: "Group", display: "Storm", level: "slice", boundary: "home" },
    "storm-pm": { _tag: "Agent", in: "storm", role: "pm" }
  },
  edges: []
})

describe("who acted", () => {
  it("lists everyone with a row once, sorted, names that are not node names included, but never a team", () => {
    const rows: ReadonlyArray<Fact> = [
      ...facts,
      fact(0, "node", "storm", "2026-12-06T10:20:00Z"),
      { ...fact(1, "message", "shane", "2026-12-06T10:25:00Z"), actor: { _tag: "System", name: "graph" } },
      { ...fact(2, "message", "shane", "2026-12-06T10:26:00Z"), actor: { _tag: "System", name: "Shane" } }
    ]

    assert.deepStrictEqual(actors(fedWith(everything, rows, stored), withTeam), [
      "Shane",
      "graph",
      "storm-lead",
      "storm-pm",
      "storm-queue"
    ])
  })
})

describe("the Timeline's kinds, read from the graph's taxonomy", () => {
  it("shows a relabelled category under the graph's label, gathering the same facts", () => {
    const relabelled = taxonomyOf(graphWith({ plan: { label: "Work", description: "", emittedBy: [] } }))
    const queued = linesOf(everything, facts, relabelled).find((line) => line.fact.kind === "queue")

    assert.deepStrictEqual([queued?.category, queued?.label], ["plan", "Work"])
  })

  it("shows a fact no entry gathers under its own kind name, as a filter of its own", () => {
    const toolless = taxonomyOf(graphWith({ tool: { label: "Tool", description: "", emittedBy: [], covers: [] } }))
    const started = [fact(0, "terminal", "storm-pm", "2026-12-06T09:00:00Z")]

    assert.deepStrictEqual(
      linesOf(everything, started, toolless).map((line) => [line.category, line.label]),
      [["terminal", "terminal"]]
    )
    assert.include(
      countsFor(everything, started, toolless).map((count) => count.label),
      "terminal 1"
    )
  })

  it.prop(
    "counts every fact under exactly one kind, whatever the graph gathers where",
    { kinds: Schema.Array(FactKind).check(Schema.isMaxLength(4)), covers: Schema.Array(FactKind) },
    ({ kinds, covers }) => {
      const taxonomy = taxonomyOf(graphWith({ spike: { label: "Spike", description: "", emittedBy: [], covers } }))
      const shown = kinds.map((kind, index) => fact(index, kind, "storm-pm", "2026-12-06T09:00:00Z"))

      const total = countsFor(everything, shown, taxonomy)
        .map((count) => Number(count.label.split(" ").at(-1)))
        .reduce((sum, count) => sum + count, 0)

      assert.strictEqual(Option.isSome(overlapOf(taxonomy)) || total === shown.length, true)
    }
  )
})

describe("quiet kinds", () => {
  const withRenewals: ReadonlyArray<Fact> = [
    ...facts,
    fact(4, "lease", "worker", "2026-12-06T10:20:00Z"),
    fact(5, "queue", "storm-queue", "2026-12-06T10:30:00Z")
  ]

  const lease = Category.make("lease")

  it("the default view leaves out renewals, and keeps the queue's own rows, a lapsed release among them", () => {
    const shown = texts(linesOf(everything, withRenewals, stored))

    assert.notInclude(shown, "worker lease 4")
    assert.include(shown, "storm-queue queue 5")
  })

  it("showing the Lease kind shows the renewals", () => {
    assert.deepStrictEqual(texts(linesOf({ ...everything, kinds: [lease] }, withRenewals, stored)), ["worker lease 4"])
  })

  it("the Lease kind still offers its filter, with its count", () => {
    const offered = countsFor(everything, withRenewals, stored).map((count) => count.label)

    assert.include(offered, "Lease 1")
  })

  it("a graph that relabels the Lease kind keeps it quiet unless it says otherwise", () => {
    const relabelled = taxonomyOf(graphWith({ lease: { label: "Kept", description: "", emittedBy: ["Agent"] } }))

    const loud = taxonomyOf(
      graphWith({ lease: { label: "Kept", description: "", emittedBy: ["Agent"], quiet: false } })
    )

    assert.notInclude(texts(linesOf(everything, withRenewals, relabelled)), "worker lease 4")
    assert.include(texts(linesOf(everything, withRenewals, loud)), "worker lease 4")
  })
})
