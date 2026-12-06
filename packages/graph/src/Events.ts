import { EventId, NodeName } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { isReservedKind } from "@storm/kernel/ShownKinds.ts"
import { Schema } from "effect"

export const EventKind = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*$/))
  .check(Schema.makeFilter((name: string) => !isReservedKind(name)))
  .pipe(Schema.brand("EventKind"))
export type EventKind = typeof EventKind.Type

export const decisionKind = EventKind.make("decision")

export const EventSpec = Schema.Struct({
  label: Schema.NonEmptyString,
  description: Schema.String,
  emittedBy: Schema.Array(Schema.NonEmptyString),
  marks: Schema.optionalKey(Schema.Array(Mark))
})
export type EventSpec = typeof EventSpec.Type

const isEventKind = Schema.is(EventKind)

export const Events = Schema.Record(Schema.String, EventSpec).check(
  Schema.makeFilter((events) => Object.keys(events).every(isEventKind))
)
export type Events = typeof Events.Type

export const KindEntry = Schema.Struct({
  kind: EventKind,
  label: Schema.NonEmptyString,
  description: Schema.String,
  marks: Schema.Array(Mark)
})
export type KindEntry = typeof KindEntry.Type

export const NewEvent = Schema.Struct({
  kind: EventKind,
  text: Schema.NonEmptyString,
  why: Schema.optionalKey(Schema.NonEmptyString),
  alternatives: Schema.optionalKey(Schema.Array(Schema.NonEmptyString))
})
export type NewEvent = typeof NewEvent.Type

export class EventRefused extends Schema.TaggedError<EventRefused, { readonly brand: unique symbol }>()(
  "EventRefused",
  { node: NodeName, kind: EventKind, message: Schema.NonEmptyString }
) {}

export class MarkRefused extends Schema.TaggedError<MarkRefused, { readonly brand: unique symbol }>()("MarkRefused", {
  event: EventId,
  kind: EventKind,
  mark: Mark,
  message: Schema.NonEmptyString
}) {}
