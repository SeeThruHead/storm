import type { Definition } from "@storm/graph/Definition.ts"
import type { KindEntry } from "@storm/graph/Events.ts"
import { EventKindName } from "@storm/timeline/Fact.ts"
import type { Fact, FactKind, MarkDetail } from "@storm/timeline/Fact.ts"
import { EventId, MarkId, NodeName } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { timelineCategories } from "@storm/kernel/ShownKinds.ts"
import { Array as Arr, DateTime, Duration, Option, Schema } from "effect"

export const BuiltIn = Schema.Literals(timelineCategories)
export type BuiltIn = typeof BuiltIn.Type

export const Category = Schema.Union([BuiltIn, EventKindName])
export type Category = typeof Category.Type

const builtIns: ReadonlyArray<Category> = BuiltIn.literals

const builtInLabels: Readonly<Record<BuiltIn, string>> = {
  message: "Message",
  tool: "Tool",
  code: "Code",
  ci: "CI",
  ask: "Ask",
  error: "Error",
  deploy: "Deploy",
  plan: "Plan"
}

const builtInLabelOf: ReadonlyMap<string, string> = new Map(Object.entries(builtInLabels))

const sameName = (left: string, right: string): boolean => left === right

export const categoriesOf = (taxonomy: ReadonlyArray<KindEntry>): ReadonlyArray<Category> => [
  ...builtIns,
  ...taxonomy.map((entry) => EventKindName.make(entry.kind))
]

const entryFor = (taxonomy: ReadonlyArray<KindEntry>, category: string): KindEntry | undefined =>
  taxonomy.find((entry) => sameName(entry.kind, category))

export const labelOf = (taxonomy: ReadonlyArray<KindEntry>, category: Category): string =>
  builtInLabelOf.get(category) ?? entryFor(taxonomy, category)?.label ?? category

export const marksFor = (taxonomy: ReadonlyArray<KindEntry>, category: Category): ReadonlyArray<string> =>
  entryFor(taxonomy, category)?.marks ?? []

const categoryOfKind: Readonly<Record<FactKind, BuiltIn>> = {
  ticket: "plan",
  doc: "plan",
  queue: "plan",
  room: "message",
  message: "message",
  pr: "code",
  deploy: "deploy",
  node: "tool",
  error: "error",
  session: "tool",
  terminal: "tool",
  mark: "tool",
  other: "tool"
}

const builtInByKind: ReadonlyMap<string, BuiltIn> = new Map(Object.entries(categoryOfKind))

export const categoryOf = (fact: Fact): Category => {
  if (fact.marked !== undefined) return fact.marked.kind
  return builtInByKind.get(fact.kind) ?? EventKindName.make(fact.kind)
}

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
  (reading: Reading) =>
  (fact: Fact): boolean =>
    reading.kinds.length === 0 || reading.kinds.includes(categoryOf(fact))

const seenOf = (reading: Reading, facts: ReadonlyArray<Fact>): ReadonlyArray<Fact> =>
  facts.slice(0, reading.seen ?? facts.length)

const inScope = (reading: Reading, facts: ReadonlyArray<Fact>): ReadonlyArray<Fact> => {
  const from = Option.flatMap(latest(facts), (now) => startOf(reading.since, now))
  return seenOf(reading, facts).filter(atLevel(reading)).filter(byAgent(reading)).filter(after(from))
}

export const PendingMark = Schema.Struct({ id: MarkId, event: EventId, kind: EventKindName, mark: Mark })
export type PendingMark = typeof PendingMark.Type

export const PendingMarks = Schema.Record(Schema.String, PendingMark)
export type PendingMarks = typeof PendingMarks.Type

const pendingOf = (pending: PendingMarks, fact: Fact): PendingMark | undefined =>
  fact.event === undefined ? undefined : pending[fact.event.id]

export const confirmed = (pending: PendingMarks, fact: Fact): PendingMarks =>
  Object.fromEntries(Object.entries(pending).filter(([, mark]) => mark.id !== fact.marked?.id))

export type Line = {
  readonly fact: Fact
  readonly day: string | null
  readonly time: string
  readonly mark: string | null
  readonly pending: boolean
  readonly marks: ReadonlyArray<string>
  readonly label: string
}

const dayOf = (fact: Fact): string => DateTime.formatIsoDateUtc(fact.at)

const timeOf = (fact: Fact): string => DateTime.formatIso(fact.at).slice(11, 16)

const firstOfDay = (shown: ReadonlyArray<Fact>, index: number): boolean =>
  Option.match(Arr.get(shown, index - 1), {
    onNone: () => true,
    onSome: (before) => Option.exists(Arr.get(shown, index), (fact) => dayOf(before) !== dayOf(fact))
  })

const markable = (taxonomy: ReadonlyArray<KindEntry>, fact: Fact): ReadonlyArray<string> =>
  fact.event === undefined ? [] : marksFor(taxonomy, categoryOf(fact))

export const lines = (
  reading: Reading,
  facts: ReadonlyArray<Fact>,
  taxonomy: ReadonlyArray<KindEntry>,
  pending: PendingMarks = {}
): ReadonlyArray<Line> => {
  const marks = latestMarks(facts)
  const shown = oldestFirst(inScope(reading, facts).filter(ofKind(reading)).filter(ofMark(reading, marks))).toReversed()
  return shown.map((fact, index) => ({
    fact,
    day: firstOfDay(shown, index) ? dayOf(fact) : null,
    time: timeOf(fact),
    mark: pendingOf(pending, fact)?.mark ?? markOf(marks, fact),
    pending: pendingOf(pending, fact) !== undefined,
    marks: markable(taxonomy, fact),
    label: labelOf(taxonomy, categoryOf(fact))
  }))
}

export const waiting = (reading: Reading, facts: ReadonlyArray<Fact>): number =>
  reading.seen === null
    ? 0
    : facts
        .slice(reading.seen)
        .filter(atLevel(reading))
        .filter(byAgent(reading))
        .filter(ofKind(reading))
        .filter(ofMark(reading, latestMarks(facts))).length

export type Count = { readonly category: Category; readonly label: string }

export const counts = (
  reading: Reading,
  facts: ReadonlyArray<Fact>,
  taxonomy: ReadonlyArray<KindEntry>
): ReadonlyArray<Count> => {
  const shown = inScope(reading, facts)
  return categoriesOf(taxonomy).map((category) => ({
    category,
    label: `${labelOf(taxonomy, category)} ${shown.filter((fact) => categoryOf(fact) === category).length}`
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
