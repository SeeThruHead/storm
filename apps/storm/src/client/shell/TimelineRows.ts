import type { Fact, FactKind } from "@storm/timeline/Fact.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Array as Arr, DateTime, Duration, Option, Schema } from "effect"

export const Category = Schema.Literals(["message", "tool", "code", "ci", "ask", "error", "deploy", "plan"])
export type Category = typeof Category.Type

export const categories: ReadonlyArray<Category> = Category.literals

export const labels: Readonly<Record<Category, string>> = {
  message: "Message",
  tool: "Tool",
  code: "Code",
  ci: "CI",
  ask: "Ask",
  error: "Error",
  deploy: "Deploy",
  plan: "Plan"
}

const categoryOfKind: Readonly<Record<FactKind, Category>> = {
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
  other: "tool"
}

export const categoryOf = (fact: Fact): Category => categoryOfKind[fact.kind]

export const Since = Schema.Literals(["hour", "today", "all"])
export type Since = typeof Since.Type

export const Everything = Schema.TaggedStruct("Everything", {})
export const OneGroup = Schema.TaggedStruct("OneGroup", { group: NodeName })
export const OneAgent = Schema.TaggedStruct("OneAgent", { agent: NodeName })
export const Level = Schema.Union([Everything, OneGroup, OneAgent])
export type Level = typeof Level.Type

export const Reading = Schema.Struct({
  level: Level,
  kinds: Schema.Array(Category),
  agent: Schema.NullOr(Schema.String),
  since: Since,
  seen: Schema.NullOr(Schema.Int)
})
export type Reading = typeof Reading.Type

export const everything: Reading = { level: { _tag: "Everything" }, kinds: [], agent: null, since: "all", seen: null }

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

export type Line = { readonly fact: Fact; readonly day: string | null; readonly time: string }

const dayOf = (fact: Fact): string => DateTime.formatIsoDateUtc(fact.at)

const timeOf = (fact: Fact): string => DateTime.formatIso(fact.at).slice(11, 16)

const firstOfDay = (shown: ReadonlyArray<Fact>, index: number): boolean =>
  Option.match(Arr.get(shown, index - 1), {
    onNone: () => true,
    onSome: (before) => Option.exists(Arr.get(shown, index), (fact) => dayOf(before) !== dayOf(fact))
  })

export const lines = (reading: Reading, facts: ReadonlyArray<Fact>): ReadonlyArray<Line> => {
  const shown = oldestFirst(inScope(reading, facts).filter(ofKind(reading))).toReversed()
  return shown.map((fact, index) => ({
    fact,
    day: firstOfDay(shown, index) ? dayOf(fact) : null,
    time: timeOf(fact)
  }))
}

export const waiting = (reading: Reading, facts: ReadonlyArray<Fact>): number =>
  reading.seen === null
    ? 0
    : facts.slice(reading.seen).filter(atLevel(reading)).filter(byAgent(reading)).filter(ofKind(reading)).length

export type Count = { readonly category: Category; readonly label: string }

export const counts = (reading: Reading, facts: ReadonlyArray<Fact>): ReadonlyArray<Count> => {
  const shown = inScope(reading, facts)
  return categories.map((category) => ({
    category,
    label: `${labels[category]} ${shown.filter((fact) => categoryOf(fact) === category).length}`
  }))
}

export const agents = (facts: ReadonlyArray<Fact>): ReadonlyArray<string> => [...new Set(facts.map(actorOf))].toSorted()

export const toggled = (kinds: ReadonlyArray<Category>, category: Category): ReadonlyArray<Category> =>
  kinds.includes(category) ? kinds.filter((kind) => kind !== category) : [...kinds, category]

export const kept = (facts: ReadonlyArray<Fact>, fact: Fact): ReadonlyArray<Fact> =>
  facts.some((known) => known.id === fact.id) ? facts : [...facts, fact]
