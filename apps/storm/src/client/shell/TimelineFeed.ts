import type { KindEntry } from "@storm/graph/Events.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { TimelineCursor } from "@storm/timeline/Actions.ts"
import type { Page } from "@storm/timeline/Actions.ts"
import * as Counts from "@storm/timeline/Counts.ts"
import { Fact, FactFilter, FactSeq, actorNameOf, countedKind, matches } from "@storm/timeline/Fact.ts"
import { unmarked } from "@storm/timeline/Paging.ts"
import { Array as Arr, DateTime, Duration, Option, Schema } from "effect"
import type { Since } from "./TimelineRows.ts"

export const Older = Schema.Union([
  Schema.TaggedStruct("Unread", {}),
  Schema.TaggedStruct("More", { cursor: TimelineCursor }),
  Schema.TaggedStruct("Start", {})
]).pipe(Schema.toTaggedUnion("_tag"))

export type Older = typeof Older.Type

export const Feed = Schema.Struct({
  filter: FactFilter,
  rows: Schema.Array(Fact),
  older: Older,
  loading: Schema.Boolean,
  counts: Counts.Counts,
  countedTo: FactSeq,
  reached: FactSeq,
  cut: FactSeq,
  waiting: Schema.Array(Fact)
})

export type Feed = typeof Feed.Type

const encodeFilter = Schema.encodeSync(Schema.fromJsonString(Schema.toCodecJson(FactFilter)))

export const filterKey = (filter: FactFilter): string => encodeFilter(filter)

const sameFilter = (left: FactFilter, right: FactFilter): boolean => filterKey(left) === filterKey(right)

export const opened = (filter: FactFilter): Feed => ({
  filter,
  rows: [],
  older: Older.cases.Unread.make({}),
  loading: true,
  counts: Counts.empty,
  countedTo: FactSeq.make(0),
  reached: FactSeq.make(0),
  cut: FactSeq.make(0),
  waiting: []
})

const markedIn = (filter: FactFilter, fact: Fact): boolean =>
  filter.marks === undefined || (fact.event !== undefined && filter.marks.includes(fact.mark ?? unmarked))

export const belongs =
  (filter: FactFilter) =>
  (fact: Fact): boolean =>
    matches(filter)(fact) && markedIn(filter, fact)

const holds = (rows: ReadonlyArray<Fact>, fact: Fact): boolean => rows.some((row) => row.id === fact.id)

const seqOf = (fact: Fact): number => fact.seq ?? 0

const countOf = (fact: Fact): Counts.Counts =>
  Counts.one(fact.at.epochMilliseconds, Counts.countKey(countedKind(fact), actorNameOf(fact), fact.slice))

const remarked = (filter: FactFilter, rows: ReadonlyArray<Fact>, fact: Fact): ReadonlyArray<Fact> => {
  const marked = fact.marked

  if (marked === undefined) return rows

  return rows
    .map((row) => (row.event?.id === marked.event ? { ...row, mark: marked.mark } : row))
    .filter((row) => row.event?.id !== marked.event || belongs(filter)(row))
}

const counted = (feed: Feed, fact: Fact): Feed =>
  seqOf(fact) > feed.countedTo
    ? { ...feed, counts: Counts.combine(feed.counts, countOf(fact)), countedTo: FactSeq.make(seqOf(fact)) }
    : feed

const listed = (feed: Feed, fact: Fact, paused: boolean): Feed => {
  if (seqOf(fact) <= feed.cut) return feed

  if (!belongs(feed.filter)(fact)) return feed

  if (holds(feed.rows, fact) || holds(feed.waiting, fact)) return feed

  return paused ? { ...feed, waiting: [fact, ...feed.waiting] } : { ...feed, rows: [fact, ...feed.rows] }
}

export const arrived = (feed: Feed, fact: Fact, paused: boolean): Feed => {
  if (Older.isAnyOf(["Unread"])(feed.older)) return feed

  const marked = {
    ...feed,
    rows: remarked(feed.filter, feed.rows, fact),
    waiting: remarked(feed.filter, feed.waiting, fact)
  }

  const reached = { ...marked, reached: FactSeq.make(Math.max(feed.reached, seqOf(fact))) }

  return listed(counted(reached, fact), fact, paused)
}

const olderOf = (page: Page): Older =>
  page.older === undefined ? Older.cases.Start.make({}) : Older.cases.More.make({ cursor: page.older })

const appended = (rows: ReadonlyArray<Fact>, more: ReadonlyArray<Fact>): ReadonlyArray<Fact> => {
  const held = new Set(rows.map((row) => row.id))

  return [...rows, ...more.filter((fact) => !held.has(fact.id))]
}

export const paged = (feed: Feed, filter: FactFilter, page: Page): Feed => {
  if (!sameFilter(feed.filter, filter)) return feed

  if (!Older.isAnyOf(["Unread"])(feed.older))
    return { ...feed, rows: appended(feed.rows, page.facts), older: olderOf(page), loading: false }
  const countedTo = page.countedTo ?? FactSeq.make(0)

  return {
    ...feed,
    rows: page.facts,
    older: olderOf(page),
    loading: false,
    counts: page.counts ?? Counts.empty,
    countedTo,
    reached: countedTo,
    cut: countedTo
  }
}

export const loadingOlder = (feed: Feed): Feed => ({ ...feed, loading: true })

export const stopped = (feed: Feed): Feed => ({ ...feed, loading: false })

export const caughtUp = (feed: Feed): Feed => ({ ...feed, rows: [...feed.waiting, ...feed.rows], waiting: [] })

export const atStart = (feed: Feed): boolean => Older.isAnyOf(["Start"])(feed.older)

export const nextCursor = (feed: Feed): Option.Option<TimelineCursor> =>
  Older.isAnyOf(["More"])(feed.older) && !feed.loading ? Option.some(feed.older.cursor) : Option.none()

export const fromFor = (since: Since, now: DateTime.Utc): Option.Option<DateTime.Utc> => {
  if (since === "all") return Option.none()

  if (since === "today") return Option.some(DateTime.startOf(now, "day"))
  const hourAgo = DateTime.subtractDuration(now, Duration.hours(1)).epochMilliseconds

  return Option.some(DateTime.makeUnsafe(Counts.quarterStart(hourAgo)))
}

export type Scope = {
  readonly group: Option.Option<NodeName>
  readonly actors: ReadonlyArray<NodeName>
  readonly from: Option.Option<DateTime.Utc>
}

const covered = (taxonomy: ReadonlyArray<KindEntry>, category: string): ReadonlyArray<string> => [
  category,
  ...(taxonomy.find((entry) => entry.kind === category)?.covers ?? [])
]

const quietKinds = (taxonomy: ReadonlyArray<KindEntry>): ReadonlyArray<string> => [
  ...new Set(taxonomy.filter((entry) => entry.quiet === true).flatMap((entry) => covered(taxonomy, entry.kind)))
]

const onlyActor = (actors: ReadonlyArray<NodeName>): Option.Option<NodeName> =>
  new Set(actors).size === 1 ? Option.fromNullishOr(actors[0]) : Option.none()

export const filterOf = (
  scope: Scope,
  categories: ReadonlyArray<string>,
  marks: ReadonlyArray<string> | null,
  taxonomy: ReadonlyArray<KindEntry>
): FactFilter => {
  const actor = onlyActor(scope.actors)
  const nobody = scope.actors.length > 0 && Option.isNone(actor)
  const kinds = nobody ? [] : [...new Set(categories.flatMap((category) => covered(taxonomy, category)))]
  const hidden = categories.length > 0 ? [] : quietKinds(taxonomy)

  return {
    ...Option.match(scope.group, { onNone: () => ({}), onSome: (slice) => ({ slice }) }),
    ...Option.match(actor, { onNone: () => ({}), onSome: (only) => ({ actor: only }) }),
    ...Option.match(scope.from, { onNone: () => ({}), onSome: (since) => ({ since }) }),
    ...(kinds.length > 0 || nobody ? { countedKinds: kinds } : {}),
    ...(hidden.length > 0 ? { hiddenKinds: hidden } : {}),
    ...(marks === null ? {} : { marks })
  }
}

const categoryOfKind = (taxonomy: ReadonlyArray<KindEntry>, kind: string): string =>
  taxonomy.find((entry) => entry.kind === kind || (entry.covers ?? []).some((name) => name === kind))?.kind ?? kind

const inGroup = (scope: Scope, parts: Counts.KeyParts): boolean =>
  Option.match(scope.group, { onNone: () => true, onSome: (group) => parts.place === group })

const inScope =
  (scope: Scope) =>
  (parts: Counts.KeyParts): boolean => {
    if (!inGroup(scope, parts)) return false

    return scope.actors.every((actor) => parts.actor === actor)
  }

const summed = (group: ReadonlyArray<readonly [string, number]>): number => group.reduce((total, [, n]) => total + n, 0)

export const tallied = (
  counts: Counts.Counts,
  scope: Scope,
  taxonomy: ReadonlyArray<KindEntry>
): ReadonlyMap<string, number> => {
  const pairs = Counts.entries(
    Counts.since(
      counts,
      Option.map(scope.from, (from) => from.epochMilliseconds)
    )
  )
    .filter(([parts]) => inScope(scope)(parts))
    .map(([parts, n]) => [categoryOfKind(taxonomy, parts.kind), n] as const)

  return new Map(
    Object.entries(Arr.groupBy(pairs, ([category]) => category)).map(([category, group]) => [category, summed(group)])
  )
}

export const actorsIn = (counts: Counts.Counts): ReadonlyArray<string> =>
  [...new Set(Counts.entries(Counts.since(counts, Option.none())).map(([parts]) => parts.actor))].toSorted()
