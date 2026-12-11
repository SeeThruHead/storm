import { Node } from "@storm/graph/Definition.ts"
import type { Definition } from "@storm/graph/Definition.ts"
import type { IconName, KindEntry } from "@storm/graph/Events.ts"
import { EventKindName } from "@storm/timeline/Fact.ts"
import { actorNameOf } from "@storm/timeline/Fact.ts"
import type { Fact, FactFilter } from "@storm/timeline/Fact.ts"
import { actorsIn, filterOf, tallied } from "./TimelineFeed.ts"
import type { Feed, Scope } from "./TimelineFeed.ts"
import { EventId, MarkId, NodeName } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { UserAction, isGoing } from "./Outbox.ts"
import type { Outbox, Pending } from "./Outbox.ts"
import { Array as Arr, DateTime, Option, Schema } from "effect"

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
export const Level = Schema.Union([Everything, OneGroup, OneAgent]).pipe(Schema.toTaggedUnion("_tag"))

export type Level = typeof Level.Type

export const unmarked = "unmarked"

export const Reading = Schema.Struct({
  level: Level,
  kinds: Schema.Array(Category),
  agent: Schema.NullOr(Schema.String),
  since: Since,
  seen: Schema.NullOr(Schema.Int),
  from: Schema.NullOr(Schema.DateTimeUtc),
  marks: Schema.NullOr(Schema.Array(Schema.String)),
  notice: Schema.optionalKey(Schema.String)
})

export type Reading = typeof Reading.Type

export const everything: Reading = {
  level: Level.cases.Everything.make({}),
  kinds: [],
  agent: null,
  since: "all",
  seen: null,
  from: null,
  marks: null
}

export const decisions: Reading = {
  ...everything,
  kinds: [EventKindName.make("decision")],
  marks: [unmarked, "question", "terrible"]
}

export const actorOf = actorNameOf

const levelActors = (level: Level): ReadonlyArray<NodeName> => (Level.isAnyOf(["OneAgent"])(level) ? [level.agent] : [])

export const scopeOf = (reading: Reading): Scope => ({
  group: Level.isAnyOf(["OneGroup"])(reading.level) ? Option.some(reading.level.group) : Option.none(),
  actors: [...levelActors(reading.level), ...(reading.agent === null ? [] : [NodeName.make(reading.agent)])],
  from: Option.fromNullishOr(reading.from)
})

export const filterFor = (reading: Reading, taxonomy: ReadonlyArray<KindEntry>): FactFilter =>
  filterOf(scopeOf(reading), reading.kinds, reading.marks, taxonomy)

type PendingMark = { readonly id: MarkId; readonly event: EventId; readonly mark: Mark }

export type PendingMarks = Readonly<Record<string, PendingMark>>

const pendingMarkOf = (item: Pending): ReadonlyArray<PendingMark> => {
  if (!UserAction.isAnyOf(["MarkEvent"])(item.action) || !isGoing(item)) return []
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

const markShown = (pending: PendingMarks, fact: Fact): string | null => {
  if (fact.event === undefined) return null

  return pendingOf(pending, fact)?.mark ?? fact.mark ?? unmarked
}

export const lines = (
  feed: Feed,
  taxonomy: ReadonlyArray<KindEntry>,
  pending: PendingMarks = {}
): ReadonlyArray<Line> => {
  const shown = feed.rows

  const lineOf = (fact: Fact, index: number, category: Category): Line => ({
    fact,
    day: firstOfDay(shown, index) ? dayOf(fact) : null,
    time: timeOf(fact),
    mark: markShown(pending, fact),
    pending: pendingOf(pending, fact) !== undefined,
    marks: fact.event === undefined ? [] : marksFor(taxonomy, category),
    label: labelOf(taxonomy, category),
    category,
    icon: iconOf(taxonomy, category)
  })

  return shown.map((fact, index) => lineOf(fact, index, categoryOf(taxonomy)(fact)))
}

export const waiting = (feed: Feed): number => feed.waiting.length

export type Count = { readonly category: Category; readonly label: string; readonly icon: IconName }

export const counts = (reading: Reading, feed: Feed, taxonomy: ReadonlyArray<KindEntry>): ReadonlyArray<Count> => {
  const totals = tallied(feed.counts, scopeOf(reading), taxonomy)

  const categories = [
    ...new Set([...taxonomy.map((entry) => entry.kind), ...totals.keys()].map((kind) => EventKindName.make(kind)))
  ]

  return categories.map((category) => ({
    category,
    label: `${labelOf(taxonomy, category)} ${totals.get(category) ?? 0}`,
    icon: iconOf(taxonomy, category)
  }))
}

export const markChoices = (reading: Reading, taxonomy: ReadonlyArray<KindEntry>): ReadonlyArray<string> => [
  unmarked,
  ...new Set(reading.kinds.flatMap((kind) => marksFor(taxonomy, kind)))
]

const teams = (graph: Definition): ReadonlyArray<string> =>
  Object.entries(graph.nodes).flatMap(([name, node]) => (Node.isAnyOf(["Group"])(node) ? [name] : []))

export const actors = (feed: Feed, graph: Definition): ReadonlyArray<string> =>
  actorsIn(feed.counts).filter((name) => !teams(graph).includes(name))

export const toggled = <A>(chosen: ReadonlyArray<A>, choice: A): ReadonlyArray<A> =>
  chosen.includes(choice) ? chosen.filter((kind) => kind !== choice) : [...chosen, choice]

export const shownName = (graph: Definition, name: string): string => {
  const node = graph.nodes[NodeName.make(name)]

  return node !== undefined && Node.isAnyOf(["Human"])(node) ? node.display : name
}
