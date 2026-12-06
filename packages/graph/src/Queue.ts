import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import type { StoredFact } from "@storm/primitives/Fact.ts"
import * as Projection from "@storm/primitives/Projection.ts"
import { Option, Schema } from "effect"
import { Flow, isFlow } from "./Flow.ts"
import { editOf } from "./GraphFacts.ts"

export const QueueItem = Schema.Struct({ id: MessageId, text: Schema.NonEmptyString, at: Schema.DateTimeUtc })
export type QueueItem = typeof QueueItem.Type

export const Waiting = Schema.TaggedStruct("Waiting", { item: QueueItem })
export const Held = Schema.TaggedStruct("Held", { item: QueueItem, by: NodeName, takenAt: Schema.DateTimeUtc })

export const Entry = Schema.Union([Waiting, Held])
export type Entry = typeof Entry.Type

export const Queues = Schema.Record(NodeName, Schema.Array(Entry))
export type Queues = typeof Queues.Type

export const entriesIn = (queues: Queues, queue: NodeName): ReadonlyArray<Entry> => queues[queue] ?? []

const has = (entries: ReadonlyArray<Entry>, id: MessageId): boolean => entries.some((entry) => entry.item.id === id)

const isWaiting = (entry: Entry): entry is typeof Waiting.Type => entry._tag === "Waiting"

const enqueue = (queues: Queues, queue: NodeName, item: QueueItem): Queues => {
  const entries = entriesIn(queues, queue)

  return has(entries, item.id) ? queues : { ...queues, [queue]: [...entries, Waiting.make({ item })] }
}

const hold =
  (id: MessageId, by: NodeName, takenAt: Flow["at"]) =>
  (entry: Entry): Entry =>
    isWaiting(entry) && entry.item.id === id ? Held.make({ item: entry.item, by, takenAt }) : entry

const take = (queues: Queues, flow: Extract<Flow, { _tag: "ItemTaken" }>, id: MessageId): Queues => ({
  ...queues,
  [flow.queue]: entriesIn(queues, flow.queue).map(hold(id, flow.by, flow.at))
})

const isHeldBy = (entry: Entry, by: NodeName): entry is typeof Held.Type => entry._tag === "Held" && entry.by === by

const waitingAgain = (entry: typeof Held.Type): Entry => Waiting.make({ item: entry.item })

const release =
  (id: MessageId, by: NodeName) =>
  (entry: Entry): Entry =>
    isHeldBy(entry, by) && entry.item.id === id ? waitingAgain(entry) : entry

const releaseAllOf =
  (by: NodeName) =>
  (entry: Entry): Entry =>
    isHeldBy(entry, by) ? waitingAgain(entry) : entry

const releasedFrom = (queues: Queues, queue: NodeName, id: MessageId, by: NodeName): Queues => ({
  ...queues,
  [queue]: entriesIn(queues, queue).map(release(id, by))
})

export const gone = (queues: Queues, node: NodeName): Queues =>
  Object.fromEntries(Object.entries(queues).map(([queue, entries]) => [queue, entries.map(releaseAllOf(node))]))

export type Hold = { readonly item: QueueItem; readonly holder: NodeName }

export const holdOf = (queues: Queues, queue: NodeName, id: MessageId): Option.Option<Hold> =>
  Option.fromNullishOr(
    entriesIn(queues, queue).flatMap((entry) =>
      entry._tag === "Held" && entry.item.id === id ? [{ item: entry.item, holder: entry.by }] : []
    )[0]
  )

export const step = (queues: Queues, flow: Flow): Queues => {
  if (flow._tag === "ItemEnqueued" && flow.id !== undefined) {
    return enqueue(queues, flow.queue, { id: flow.id, text: flow.item, at: flow.at })
  }
  if (flow._tag === "ItemTaken" && flow.id !== undefined) return take(queues, flow, flow.id)
  if (flow._tag === "ItemReleased") return releasedFrom(queues, flow.queue, flow.id, flow.holder)

  return queues
}

export const next = (queues: Queues, queue: NodeName): Option.Option<QueueItem> =>
  Option.map(Option.fromNullishOr(entriesIn(queues, queue).find(isWaiting)), (entry) => entry.item)

const readFlow = Schema.decodeUnknownOption(Schema.toCodecJson(Flow))

const removedNode = (fact: StoredFact): Option.Option<NodeName> =>
  Option.flatMap(editOf(fact), (edit) => (edit._tag === "RemoveNode" ? Option.some(edit.name) : Option.none()))

const stepFlowFact = (queues: Queues, fact: StoredFact): Queues =>
  isFlow(fact)
    ? Option.match(readFlow(fact.data), { onNone: () => queues, onSome: (flow) => step(queues, flow) })
    : queues

const stepFact = (queues: Queues, fact: StoredFact): Queues =>
  Option.match(removedNode(fact), {
    onNone: () => stepFlowFact(queues, fact),
    onSome: (node) => gone(queues, node)
  })

export const queues = Projection.make({
  name: Projection.ProjectionName.make("graph-queues"),
  state: Schema.toCodecJson(Queues),
  initial: {},
  step: stepFact
})
