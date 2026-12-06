import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import type { StoredFact } from "@storm/primitives/Fact.ts"
import * as Projection from "@storm/primitives/Projection.ts"
import { Option, Schema } from "effect"
import { Flow, isFlow } from "./Flow.ts"

export const QueueItem = Schema.Struct({ id: MessageId, text: Schema.NonEmptyString, at: Schema.DateTimeUtc })
export type QueueItem = typeof QueueItem.Type

export const Queues = Schema.Record(NodeName, Schema.Array(QueueItem))
export type Queues = typeof Queues.Type

const itemsIn = (queues: Queues, queue: NodeName): ReadonlyArray<QueueItem> => queues[queue] ?? []

const holds = (items: ReadonlyArray<QueueItem>, id: MessageId): boolean => items.some((item) => item.id === id)

const enqueue = (queues: Queues, queue: NodeName, item: QueueItem): Queues => {
  const items = itemsIn(queues, queue)

  return holds(items, item.id) ? queues : { ...queues, [queue]: [...items, item] }
}

const take = (queues: Queues, queue: NodeName, id: MessageId): Queues => ({
  ...queues,
  [queue]: itemsIn(queues, queue).filter((item) => item.id !== id)
})

export const step = (queues: Queues, flow: Flow): Queues => {
  if (flow._tag === "ItemEnqueued" && flow.id !== undefined) {
    return enqueue(queues, flow.queue, { id: flow.id, text: flow.item, at: flow.at })
  }
  if (flow._tag === "ItemTaken" && flow.id !== undefined) return take(queues, flow.queue, flow.id)

  return queues
}

export const next = (queues: Queues, queue: NodeName): Option.Option<QueueItem> =>
  Option.fromNullishOr(itemsIn(queues, queue)[0])

const readFlow = Schema.decodeUnknownOption(Schema.toCodecJson(Flow))

const stepFact = (queues: Queues, fact: StoredFact): Queues =>
  isFlow(fact)
    ? Option.match(readFlow(fact.data), { onNone: () => queues, onSome: (flow) => step(queues, flow) })
    : queues

export const queues = Projection.make({
  name: Projection.ProjectionName.make("graph-queues"),
  state: Schema.toCodecJson(Queues),
  initial: {},
  step: stepFact
})
