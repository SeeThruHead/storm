import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { EdgeKind } from "./Definition.ts"

const at = { at: Schema.DateTimeUtc }

export const MessageSent = Schema.TaggedStruct("MessageSent", {
  ...at,
  from: NodeName,
  to: NodeName,
  along: EdgeKind,
  text: Schema.NonEmptyString,
  id: Schema.optionalKey(MessageId)
})

export const ItemEnqueued = Schema.TaggedStruct("ItemEnqueued", {
  ...at,
  queue: NodeName,
  item: Schema.NonEmptyString
})

export const ItemTaken = Schema.TaggedStruct("ItemTaken", {
  ...at,
  queue: NodeName,
  by: NodeName,
  item: Schema.NonEmptyString
})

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

export const MessageResent = Schema.TaggedStruct("MessageResent", { ...at, id: MessageId, to: NodeName })

export const Flow = Schema.Union([
  MessageSent,
  ItemEnqueued,
  ItemTaken,
  MachineChanged,
  NodeUp,
  NodeAsleep,
  NodeDown,
  MessageDeadLettered,
  MessageResent
])
export type Flow = typeof Flow.Type
