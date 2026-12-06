import type { Definition } from "@storm/graph/Definition.ts"
import type { IconName, KindEntry } from "@storm/graph/Events.ts"
import { EventKindName } from "@storm/timeline/Fact.ts"
import type { Fact, MarkDetail } from "@storm/timeline/Fact.ts"
import { EventId, MarkId, NodeName } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { isGoing } from "./Outbox.ts"
import type { Outbox, Pending } from "./Outbox.ts"
import { Array as Arr, DateTime, Duration, Option, Schema } from "effect"

export const Category = EventKindName
export type Category = typeof Category.Type

const sameName = (left: string, right: string): boolean => left === right

const entryFor = (taxonomy: ReadonlyArray<KindEntry>, category: string): KindEntry | undefined =>
  taxonomy.find((entry) => sameName(entry.kind, category))

export const labelOf = (taxonomy: ReadonlyArray<KindEntry>, category: Category): string =>
  entryFor(taxonomy, category)?.label ?? category

export const iconOf = (taxonomy: ReadonlyArray<KindEntry>, category: Category): IconName =>
  entryFor(taxonomy, category)?.icon ?? "page"

export const isQuiet = (taxonomy: ReadonlyArray<KindEntry>, category: Category): boolean =>
  entryFor(taxonomy, category)?.quiet === true

export const marksFor = (taxonomy: ReadonlyArray<KindEntry>, category: Category): ReadonlyArray<string> =>
  entryFor(taxonomy, category)?.marks ?? []

const covering = (taxonomy: ReadonlyArray<KindEntry>, kind: string): KindEntry | undefined =>
  taxonomy.find((entry) => (entry.covers ?? []).some((covered) => sameName(covered, kind)))

export const categoryOf =
  (taxonomy: ReadonlyArray<KindEntry>) =>
  (fact: Fact): Category => {
    if (fact.marked !== undefined) return fact.marked.kind
    return EventKindName.make(covering(taxonomy, fact.kind)?.kind ?? fact.kind)
  }

export const categoriesOf = (
  taxonomy: ReadonlyArray<KindEntry>,
  facts: ReadonlyArray<Fact>
): ReadonlyArray<Category> => [
  ...new Set([...taxonomy.map((entry) => EventKindName.make(entry.kind)), ...facts.map(categoryOf(taxonomy))])
]

export const Since = Schema.Literals(["hour", "today", "all"])
export type Since = typeof Since.Type

export const Everything = Schema.TaggedStruct("Everything", {})
export const OneGroup = Schema.TaggedStruct("OneGroup", { group: NodeName })
export const OneAgent = Schema.TaggedStruct("OneAgent", { agent: NodeName })
export const Level = Schema.Union([Everything, OneGroup, OneAgent])
export type Level = typeof Level.Type

export const unmarked = "unmarked"

export const Reading = Schema.Struct({
  level: Level,
  kinds: Schema.Array(Category),
  agent: Schema.NullOr(Schema.String),
  since: Since,
  seen: Schema.NullOr(Schema.Int),
  marks: Schema.NullOr(Schema.Array(Schema.String)),
  notice: Schema.optionalKey(Schema.String)
})
export type Reading = typeof Reading.Type

export const everything: Reading = {
  level: { _tag: "Everything" },
  kinds: [],
  agent: null,
  since: "all",
  seen: null,
  marks: null
}

export const decisions: Reading = {
  ...everything,
  kinds: [EventKindName.make("decision")],
  marks: [unmarked, "question", "terrible"]
}

export type Marks = Readonly<Record<string, MarkDetail>>

export const latestMarks = (facts: ReadonlyArray<Fact>): Marks =>
  Object.fromEntries(
    oldestFirst(facts).flatMap((fact) => (fact.marked === undefined ? [] : [[fact.marked.event, fact.marked]]))
  )

export const markOf = (marks: Marks, fact: Fact): string | null =>
  fact.event === undefined ? null : (marks[fact.event.id]?.mark ?? unmarked)

const ofMark =
  (reading: Reading, marks: Marks) =>
  (fact: Fact): boolean => {
    if (reading.marks === null) return true
    const mark = markOf(marks, fact)
    return mark !== null && reading.marks.includes(mark)
  }

export const actorOf = (fact: Fact): string => (fact.actor._tag === "Node" ? fact.actor.node : fact.actor.name)

const oldestFirst = (facts: ReadonlyArray<Fact>): ReadonlyArray<Fact> =>
  facts.toSorted((left, right) => left.at.epochMilliseconds - right.at.epochMilliseconds)

const latest = (facts: ReadonlyArray<Fact>): Option.Option<DateTime.Utc> =>
  Option.map(Arr.last(oldestFirst(facts)), (fact) => fact.at)

const startOf = (since: Since, now: DateTime.Utc): Option.Option<DateTime.Utc> => {
  if (since === "all") return Option.none()
  if (since === "hour") return Option.some(DateTime.subtractDuration(now, Duration.hours(1)))
  return Option.some(DateTime.startOf(now, "day"))
}

const after =
  (from: Option.Option<DateTime.Utc>) =>
  (fact: Fact): boolean =>
    Option.match(from, { onNone: () => true, onSome: (start) => DateTime.isGreaterThanOrEqualTo(fact.at, start) })

const byAgent =
  (reading: Reading) =>
  (fact: Fact): boolean =>
    reading.agent === null || actorOf(fact) === reading.agent

const atLevel =
  (reading: Reading) =>
  (fact: Fact): boolean => {
    if (reading.level._tag === "OneGroup") return fact.slice === reading.level.group
    if (reading.level._tag === "OneAgent") return actorOf(fact) === reading.level.agent

    return true
  }

const ofKind =
  (taxonomy: ReadonlyArray<KindEntry>) =>
  (reading: Reading) =>
  (fact: Fact): boolean =>
    reading.kinds.length === 0
      ? !isQuiet(taxonomy, categoryOf(taxonomy)(fact))
      : reading.kinds.includes(categoryOf(taxonomy)(fact))

const seenOf = (reading: Reading, facts: ReadonlyArray<Fact>): ReadonlyArray<Fact> =>
  facts.slice(0, reading.seen ?? facts.length)

const inScope = (reading: Reading, facts: ReadonlyArray<Fact>): ReadonlyArray<Fact> => {
  const from = Option.flatMap(latest(facts), (now) => startOf(reading.since, now))
  return seenOf(reading, facts).filter(atLevel(reading)).filter(byAgent(reading)).filter(after(from))
}

type PendingMark = { readonly id: MarkId; readonly event: EventId; readonly mark: Mark }

export type PendingMarks = Readonly<Record<string, PendingMark>>

const pendingMarkOf = (item: Pending): ReadonlyArray<PendingMark> => {
  if (item.action._tag !== "MarkEvent" || !isGoing(item)) return []
  const { event, mark, id } = item.action.payload
  return id === undefined ? [] : [{ id, event, mark }]
}

export const pendingMarksIn = (outbox: Outbox): PendingMarks =>
  Object.fromEntries(outbox.flatMap(pendingMarkOf).map((pending) => [pending.event, pending]))

const pendingOf = (pending: PendingMarks, fact: Fact): PendingMark | undefined =>
  fact.event === undefined ? undefined : pending[fact.event.id]
export type Line = {
  readonly fact: Fact
  readonly day: string | null
  readonly time: string
  readonly mark: string | null
  readonly pending: boolean
  readonly marks: ReadonlyArray<string>
  readonly label: string
  readonly category: Category
  readonly icon: IconName
}

const dayOf = (fact: Fact): string => DateTime.formatIsoDateUtc(fact.at)

const timeOf = (fact: Fact): string => DateTime.formatIso(fact.at).slice(11, 16)

const firstOfDay = (shown: ReadonlyArray<Fact>, index: number): boolean =>
  Option.match(Arr.get(shown, index - 1), {
    onNone: () => true,
    onSome: (before) => Option.exists(Arr.get(shown, index), (fact) => dayOf(before) !== dayOf(fact))
  })

export const lines = (
  reading: Reading,
  facts: ReadonlyArray<Fact>,
  taxonomy: ReadonlyArray<KindEntry>,
  pending: PendingMarks = {}
): ReadonlyArray<Line> => {
  const marks = latestMarks(facts)
  const shown = oldestFirst(
    inScope(reading, facts).filter(ofKind(taxonomy)(reading)).filter(ofMark(reading, marks))
  ).toReversed()
  const lineOf = (fact: Fact, index: number, category: Category): Line => ({
    fact,
    day: firstOfDay(shown, index) ? dayOf(fact) : null,
    time: timeOf(fact),
    mark: pendingOf(pending, fact)?.mark ?? markOf(marks, fact),
    pending: pendingOf(pending, fact) !== undefined,
    marks: fact.event === undefined ? [] : marksFor(taxonomy, category),
    label: labelOf(taxonomy, category),
    category,
    icon: iconOf(taxonomy, category)
  })
  return shown.map((fact, index) => lineOf(fact, index, categoryOf(taxonomy)(fact)))
}

export const waiting = (reading: Reading, facts: ReadonlyArray<Fact>, taxonomy: ReadonlyArray<KindEntry>): number =>
  reading.seen === null
    ? 0
    : facts
        .slice(reading.seen)
        .filter(atLevel(reading))
        .filter(byAgent(reading))
        .filter(ofKind(taxonomy)(reading))
        .filter(ofMark(reading, latestMarks(facts))).length

export type Count = { readonly category: Category; readonly label: string; readonly icon: IconName }

export const counts = (
  reading: Reading,
  facts: ReadonlyArray<Fact>,
  taxonomy: ReadonlyArray<KindEntry>
): ReadonlyArray<Count> => {
  const shown = inScope(reading, facts)
  return categoriesOf(taxonomy, shown).map((category) => ({
    category,
    label: `${labelOf(taxonomy, category)} ${shown.filter((fact) => categoryOf(taxonomy)(fact) === category).length}`,
    icon: iconOf(taxonomy, category)
  }))
}

export const markChoices = (reading: Reading, taxonomy: ReadonlyArray<KindEntry>): ReadonlyArray<string> => [
  unmarked,
  ...new Set(reading.kinds.flatMap((kind) => marksFor(taxonomy, kind)))
]

const teams = (graph: Definition): ReadonlyArray<string> =>
  Object.entries(graph.nodes).flatMap(([name, node]) => (node._tag === "Group" ? [name] : []))

export const actors = (facts: ReadonlyArray<Fact>, graph: Definition): ReadonlyArray<string> =>
  [...new Set(facts.map(actorOf))].filter((name) => !teams(graph).includes(name)).toSorted()

export const toggled = <A>(chosen: ReadonlyArray<A>, choice: A): ReadonlyArray<A> =>
  chosen.includes(choice) ? chosen.filter((kind) => kind !== choice) : [...chosen, choice]

export const kept = (facts: ReadonlyArray<Fact>, fact: Fact): ReadonlyArray<Fact> =>
  facts.some((known) => known.id === fact.id) ? facts : [...facts, fact]
