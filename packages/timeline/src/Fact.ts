import { Actor } from "@storm/kernel/Actor.ts"
import { EventId, FactId, MarkId, NodeName } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { Ref } from "@storm/kernel/Ref.ts"
import { factKinds } from "@storm/kernel/ShownKinds.ts"
import { DateTime, Schema } from "effect"

export const FactKind = Schema.Literals(factKinds)
export type FactKind = typeof FactKind.Type

export const EventKindName = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*$/)).pipe(
  Schema.brand("EventKindName")
)
export type EventKindName = typeof EventKindName.Type

export const ShownKind = Schema.Union([FactKind, EventKindName])
export type ShownKind = typeof ShownKind.Type

export const EventDetail = Schema.Struct({
  id: EventId,
  why: Schema.optionalKey(Schema.NonEmptyString),
  alternatives: Schema.optionalKey(Schema.Array(Schema.NonEmptyString))
})
export type EventDetail = typeof EventDetail.Type

export const MarkDetail = Schema.Struct({
  event: EventId,
  kind: EventKindName,
  mark: Mark,
  note: Schema.optionalKey(Schema.NonEmptyString),
  id: Schema.optionalKey(MarkId)
})
export type MarkDetail = typeof MarkDetail.Type

export const FactSeq = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(Schema.brand("FactSeq"))
export type FactSeq = typeof FactSeq.Type

export const Fact = Schema.Struct({
  id: FactId,
  at: Schema.DateTimeUtc,
  slice: NodeName,
  actor: Actor,
  kind: ShownKind,
  text: Schema.NonEmptyString,
  ref: Ref,
  event: Schema.optionalKey(EventDetail),
  marked: Schema.optionalKey(MarkDetail),
  seq: Schema.optionalKey(FactSeq),
  mark: Schema.optionalKey(Mark)
})
export type Fact = typeof Fact.Type

export const FactFilter = Schema.Struct({
  kinds: Schema.optionalKey(Schema.Array(ShownKind)),
  slice: Schema.optionalKey(NodeName),
  actor: Schema.optionalKey(NodeName),
  since: Schema.optionalKey(Schema.DateTimeUtc),
  countedKinds: Schema.optionalKey(Schema.Array(Schema.NonEmptyString)),
  hiddenKinds: Schema.optionalKey(Schema.Array(Schema.NonEmptyString)),
  marks: Schema.optionalKey(Schema.Array(Schema.NonEmptyString))
})
export type FactFilter = typeof FactFilter.Type

export const countedKind = (fact: Fact): string => fact.marked?.kind ?? fact.kind

export const actorNameOf = (fact: Fact): string => {
  if (fact.actor._tag === "Node") return fact.actor.node
  if (fact.actor._tag === "Person") return fact.actor.handle

  return fact.actor.name
}

const sameName = (left: string, right: string): boolean => left === right

const actedBy = (fact: Fact, actor: NodeName): boolean => {
  if (fact.actor._tag === "Node") return fact.actor.node === actor
  if (fact.actor._tag === "Person") return sameName(fact.actor.handle, actor)

  return false
}

const checks = (filter: FactFilter): ReadonlyArray<(fact: Fact) => boolean> => [
  (fact) => filter.kinds === undefined || filter.kinds.includes(fact.kind),
  (fact) => filter.slice === undefined || fact.slice === filter.slice,
  (fact) => filter.actor === undefined || actedBy(fact, filter.actor),
  (fact) => filter.since === undefined || DateTime.isGreaterThanOrEqualTo(fact.at, filter.since),
  (fact) => filter.countedKinds === undefined || filter.countedKinds.includes(countedKind(fact)),
  (fact) => filter.hiddenKinds === undefined || !filter.hiddenKinds.includes(countedKind(fact))
]

export const matches =
  (filter: FactFilter) =>
  (fact: Fact): boolean =>
    checks(filter).every((check) => check(fact))

export const newestFirst = (facts: ReadonlyArray<Fact>): ReadonlyArray<Fact> =>
  facts.toSorted((left, right) => right.at.epochMilliseconds - left.at.epochMilliseconds)
