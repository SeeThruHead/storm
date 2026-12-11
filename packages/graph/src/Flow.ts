import { Actor } from "@storm/kernel/Actor.ts"
import { EventId, FactId, MarkId, MessageId, NodeName, generateId } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { FactKind } from "@storm/primitives/Fact.ts"
import type { StoredFact } from "@storm/primitives/Fact.ts"
import { Effect, Schema } from "effect"
import { EdgeKind } from "./Definition.ts"
import { EventKind, NewEvent } from "./Events.ts"

const at = { at: Schema.DateTimeUtc }

export const MessageSent = Schema.TaggedStruct("MessageSent", {
  ...at,
  from: NodeName,
  to: NodeName,
  along: EdgeKind,
  text: Schema.NonEmptyString,
  id: Schema.optionalKey(MessageId),
  sender: Schema.optionalKey(Actor)
})

export type MessageSent = typeof MessageSent.Type

export const ItemEnqueued = Schema.TaggedStruct("ItemEnqueued", {
  ...at,
  queue: NodeName,
  item: Schema.NonEmptyString,
  id: Schema.optionalKey(MessageId)
})

export const ItemTaken = Schema.TaggedStruct("ItemTaken", {
  ...at,
  queue: NodeName,
  by: NodeName,
  item: Schema.NonEmptyString,
  id: Schema.optionalKey(MessageId),
  until: Schema.optionalKey(Schema.DateTimeUtc)
})

export type ItemTaken = typeof ItemTaken.Type

export const ItemReleased = Schema.TaggedStruct("ItemReleased", {
  ...at,
  queue: NodeName,
  holder: NodeName,
  by: NodeName,
  item: Schema.NonEmptyString,
  id: MessageId,
  lapsed: Schema.optionalKey(Schema.DateTimeUtc)
})

export type ItemReleased = typeof ItemReleased.Type

export const ItemRenewed = Schema.TaggedStruct("ItemRenewed", {
  ...at,
  queue: NodeName,
  holder: NodeName,
  item: Schema.NonEmptyString,
  id: MessageId,
  until: Schema.DateTimeUtc
})

export type ItemRenewed = typeof ItemRenewed.Type

export const MachineChanged = Schema.TaggedStruct("MachineChanged", {
  ...at,
  machine: NodeName,
  from: Schema.NonEmptyString,
  to: Schema.NonEmptyString,
  subject: Schema.NonEmptyString
})

export const NodeUp = Schema.TaggedStruct("NodeUp", { ...at, node: NodeName })

export const NodeAsleep = Schema.TaggedStruct("NodeAsleep", { ...at, node: NodeName })

export const NodeDown = Schema.TaggedStruct("NodeDown", { ...at, node: NodeName })

export const MessageDeadLettered = Schema.TaggedStruct("MessageDeadLettered", {
  ...at,
  id: MessageId,
  sentAt: Schema.DateTimeUtc,
  from: NodeName,
  to: NodeName,
  along: EdgeKind,
  text: Schema.NonEmptyString,
  attempts: Schema.Int
})

export type MessageDeadLettered = typeof MessageDeadLettered.Type

export const MessageResent = Schema.TaggedStruct("MessageResent", { ...at, id: MessageId, to: NodeName })

export type MessageResent = typeof MessageResent.Type

export const LetterOpened = Schema.TaggedStruct("LetterOpened", { ...at, id: MessageId, node: NodeName })

export const MessageUndelivered = Schema.TaggedStruct("MessageUndelivered", {
  ...at,
  id: MessageId,
  to: NodeName,
  reason: Schema.String
})

export const EventRecorded = Schema.TaggedStruct("EventRecorded", {
  ...at,
  id: EventId,
  node: NodeName,
  ...NewEvent.fields
})

export type EventRecorded = typeof EventRecorded.Type

export const EventMarked = Schema.TaggedStruct("EventMarked", {
  ...at,
  event: EventId,
  kind: EventKind,
  mark: Mark,
  note: Schema.optionalKey(Schema.NonEmptyString),
  by: Actor,
  id: Schema.optionalKey(MarkId)
})

export type EventMarked = typeof EventMarked.Type

export const Flow = Schema.Union([
  MessageSent,
  ItemEnqueued,
  ItemTaken,
  ItemReleased,
  ItemRenewed,
  MachineChanged,
  NodeUp,
  NodeAsleep,
  NodeDown,
  MessageDeadLettered,
  MessageResent,
  LetterOpened,
  EventRecorded,
  EventMarked,
  MessageUndelivered
]).pipe(Schema.toTaggedUnion("_tag"))

export type Flow = typeof Flow.Type

export const flowKind = FactKind.make("graph.flow")

export const isFlow = (fact: StoredFact): boolean => fact.kind === flowKind

const encodeFlow = Schema.encodeEffect(Schema.toCodecJson(Flow))

export const flowFact = Effect.fn("Flow.fact")(function* (flow: Flow) {
  const id = yield* generateId(FactId)
  const data = yield* encodeFlow(flow).pipe(Effect.orDie)

  return { id, at: flow.at, kind: flowKind, data }
})
