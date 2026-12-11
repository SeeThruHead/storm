import { Mark } from "@storm/kernel/Mark.ts"
import { Option } from "effect"
import { TimelineCursor } from "./Actions.ts"
import type { Page } from "./Actions.ts"
import { combine, countKey, empty, one } from "./Counts.ts"
import type { Counts } from "./Counts.ts"
import { actorNameOf, countedKind } from "./Fact.ts"
import type { Fact, FactFilter } from "./Fact.ts"

export const unmarked = "unmarked"

export const countOf = (fact: Fact): Counts =>
  one(fact.at.epochMilliseconds, countKey(countedKind(fact), actorNameOf(fact), fact.slice))

export const countsOf = (facts: ReadonlyArray<Fact>): Counts => facts.map(countOf).reduce(combine, empty)

export const latestMarks = (oldestFirst: ReadonlyArray<Fact>): ReadonlyMap<string, string> =>
  new Map(oldestFirst.flatMap((fact) => (fact.marked === undefined ? [] : [[fact.marked.event, fact.marked.mark]])))

const markOf = (marks: ReadonlyMap<string, string>, fact: Fact): Option.Option<string> =>
  fact.event === undefined ? Option.none() : Option.some(marks.get(fact.event.id) ?? unmarked)

export const withMark =
  (marks: ReadonlyMap<string, string>) =>
  (fact: Fact): Fact =>
    Option.match(markOf(marks, fact), { onNone: () => fact, onSome: (mark) => ({ ...fact, mark: Mark.make(mark) }) })

export const markedAs =
  (filter: FactFilter, marks: ReadonlyMap<string, string>) =>
  (fact: Fact): boolean =>
    filter.marks === undefined || Option.exists(markOf(marks, fact), (mark) => filter.marks?.includes(mark) === true)

export const pageOf = (newestFirst: ReadonlyArray<Fact>, before: Option.Option<TimelineCursor>, size: number): Page => {
  const from = Option.getOrElse(before, () => 0)
  const facts = newestFirst.slice(from, from + size)
  const next = from + size

  return next < newestFirst.length ? { facts, older: TimelineCursor.make(next) } : { facts }
}
