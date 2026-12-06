import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import type { StoredFact } from "@storm/primitives/Fact.ts"
import * as Projection from "@storm/primitives/Projection.ts"
import { DateTime, Option, Schema } from "effect"
import { Flow, isFlow } from "./Flow.ts"
import { editOf } from "./GraphFacts.ts"

export const QueueItem = Schema.Struct({ id: MessageId, text: Schema.NonEmptyString, at: Schema.DateTimeUtc })
export type QueueItem = typeof QueueItem.Type

export const Waiting = Schema.TaggedStruct("Waiting", { item: QueueItem })
export const LeaseTerm = Schema.Struct({ since: Schema.DateTimeUtc, until: Schema.DateTimeUtc })
export type LeaseTerm = typeof LeaseTerm.Type

export const Held = Schema.TaggedStruct("Held", {
  item: QueueItem,
  by: NodeName,
  takenAt: Schema.DateTimeUtc,
  lease: Schema.optionalKey(LeaseTerm)
})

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

const termOf = (since: Flow["at"], until: Flow["at"] | undefined): { readonly lease?: LeaseTerm } =>
  until === undefined ? {} : { lease: { since, until } }

const hold =
  (id: MessageId, by: NodeName, takenAt: Flow["at"], until: Flow["at"] | undefined) =>
  (entry: Entry): Entry =>
    isWaiting(entry) && entry.item.id === id
      ? Held.make({ item: entry.item, by, takenAt, ...termOf(takenAt, until) })
      : entry

const take = (queues: Queues, flow: Extract<Flow, { _tag: "ItemTaken" }>, id: MessageId): Queues => ({
  ...queues,
  [flow.queue]: entriesIn(queues, flow.queue).map(hold(id, flow.by, flow.at, flow.until))
})

const isHeldBy = (entry: Entry, by: NodeName): entry is typeof Held.Type => entry._tag === "Held" && entry.by === by

const waitingAgain = (entry: typeof Held.Type): Entry => Waiting.make({ item: entry.item })

const lapsesNow = (entry: typeof Held.Type, lapsed: Flow["at"] | undefined): boolean =>
  lapsed === undefined || (entry.lease !== undefined && DateTime.Equivalence(entry.lease.until, lapsed))

const isReleasable = (
  entry: Entry,
  id: MessageId,
  by: NodeName,
  lapsed: Flow["at"] | undefined
): entry is typeof Held.Type => {
  if (!isHeldBy(entry, by)) return false
  if (entry.item.id !== id) return false

  return lapsesNow(entry, lapsed)
}

const release =
  (id: MessageId, by: NodeName, lapsed: Flow["at"] | undefined) =>
  (entry: Entry): Entry =>
    isReleasable(entry, id, by, lapsed) ? waitingAgain(entry) : entry

const isLeasedTo = (entry: Entry, id: MessageId, holder: NodeName): entry is typeof Held.Type => {
  if (!isHeldBy(entry, holder)) return false
  if (entry.item.id !== id) return false

  return entry.lease !== undefined
}

const renew =
  (flow: Extract<Flow, { _tag: "ItemRenewed" }>) =>
  (entry: Entry): Entry =>
    isLeasedTo(entry, flow.id, flow.holder)
      ? Held.make({ ...entry, lease: { since: flow.at, until: flow.until } })
      : entry

const renewedIn = (queues: Queues, flow: Extract<Flow, { _tag: "ItemRenewed" }>): Queues => ({
  ...queues,
  [flow.queue]: entriesIn(queues, flow.queue).map(renew(flow))
})

const releaseAllOf =
  (by: NodeName) =>
  (entry: Entry): Entry =>
    isHeldBy(entry, by) ? waitingAgain(entry) : entry

const releasedFrom = (queues: Queues, flow: Extract<Flow, { _tag: "ItemReleased" }>): Queues => ({
  ...queues,
  [flow.queue]: entriesIn(queues, flow.queue).map(release(flow.id, flow.holder, flow.lapsed))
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
  if (flow._tag === "ItemReleased") return releasedFrom(queues, flow)
  if (flow._tag === "ItemRenewed") return renewedIn(queues, flow)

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

export type Leased = {
  readonly queue: NodeName
  readonly item: QueueItem
  readonly holder: NodeName
  readonly term: LeaseTerm
}

const leasedOf = (queue: NodeName, entry: Entry): ReadonlyArray<Leased> =>
  entry._tag === "Held" && entry.lease !== undefined
    ? [{ queue, item: entry.item, holder: entry.by, term: entry.lease }]
    : []

export const leasedIn = (all: Queues): ReadonlyArray<Leased> =>
  Object.entries(all).flatMap(([queue, entries]) => entries.flatMap((entry) => leasedOf(NodeName.make(queue), entry)))
