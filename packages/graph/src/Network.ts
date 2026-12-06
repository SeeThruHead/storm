import { FactId, MessageId, NodeName, generateId } from "@storm/kernel/Ids.ts"
import { FactKind, start } from "@storm/primitives/Fact.ts"
import type { StoredFact } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import type { FactLogUnavailable } from "@storm/primitives/FactLog.ts"
import { Context, DateTime, Effect, HashMap, Layer, Option, Ref, Result, Schema, Stream, SubscriptionRef } from "effect"
import { SecureRandom } from "effect/crypto"
import { GraphId, startingGraph } from "./Definition.ts"
import type { Definition, Node } from "./Definition.ts"
import { Edit, apply } from "./Edit.ts"
import type { EditRefused } from "./Edit.ts"
import { Flow, flowKind, isFlow } from "./Flow.ts"
import { GraphNode } from "./Mailbox.ts"
import { NoOutlet, NotParked, Undelivered } from "./NodeKind.ts"
import type { Message, NodeContext, Outlet } from "./NodeKind.ts"
import { hops } from "./Route.ts"
import type { Hop } from "./Route.ts"
import * as Queue from "./Queue.ts"
import type { QueueItem } from "./Queue.ts"

export const editKind = FactKind.make("graph.edited")

export const maxAttempts = 3

const sameOutlet = (left: Outlet, right: Outlet | undefined): boolean =>
  left.to === right?.to && left.along === right.along

const sameOutlets = (left: ReadonlyArray<Outlet>, right: ReadonlyArray<Outlet>): boolean =>
  left.length === right.length && left.every((outlet, index) => sameOutlet(outlet, right[index]))

const sameHop =
  (hop: Hop) =>
  (other: Hop): boolean =>
    other.to === hop.to && other.along === hop.along

const replay = (base: Definition, edits: ReadonlyArray<Edit>): Definition =>
  edits.reduce((definition, edit) => Result.getOrElse(apply(definition, edit), () => definition), base)

const EditedOn = Schema.Struct({ graph: Schema.optionalKey(GraphId) })

const decodeEditedOn = Schema.decodeUnknownOption(Schema.toCodecJson(EditedOn))

export const graphOf = (fact: StoredFact): GraphId =>
  Option.getOrElse(
    Option.flatMap(decodeEditedOn(fact.data), (edited) => Option.fromNullishOr(edited.graph)),
    () => startingGraph
  )

const asJsonObject = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Json))

const editedOn = (data: Schema.Json, graph: GraphId): Schema.Json =>
  Option.match(asJsonObject(data), { onNone: () => data, onSome: (object) => ({ ...object, graph }) })

const isEditOf =
  (graph: GraphId) =>
  (fact: StoredFact): boolean =>
    fact.kind === editKind && graphOf(fact) === graph

const isTakeable = (hop: Hop, node: Node): boolean => hop.along === "takes" && node._tag === "Queue"

const isUndelivered = (error: { readonly _tag: string }): error is Undelivered => error._tag === "Undelivered"

type Parking = Extract<Flow, { readonly _tag: "MessageDeadLettered" | "MessageResent" }>

const isParkingOf =
  (id: MessageId) =>
  (flow: Flow): flow is Parking =>
    (flow._tag === "MessageDeadLettered" || flow._tag === "MessageResent") && flow.id === id

export class Network extends Context.Service<
  Network,
  {
    readonly definition: SubscriptionRef.SubscriptionRef<Definition>
    readonly apply: (edit: Edit) => Effect.Effect<Definition, EditRefused | FactLogUnavailable>
    readonly record: (flow: Flow) => Effect.Effect<void>
    readonly wake: (name: NodeName) => Effect.Effect<void>
    readonly contextFor: (name: NodeName) => NodeContext
    readonly attempt: (message: Message) => Effect.Effect<number>
    readonly settle: (message: Message) => Effect.Effect<void>
    readonly park: (message: Message, attempts: number) => Effect.Effect<void>
    readonly enqueue: (queue: NodeName, message: Message) => Effect.Effect<void, FactLogUnavailable>
    readonly takeNext: (queue: NodeName, by: NodeName) => Effect.Effect<Option.Option<QueueItem>, FactLogUnavailable>
    readonly resend: (id: MessageId) => Effect.Effect<Message, NotParked | NoOutlet | Undelivered | FactLogUnavailable>
  }
>()("@storm/graph/Network") {
  static readonly layer = (base: Definition) =>
    Layer.effect(
      Network,
      Effect.gen(function* () {
        const log = yield* FactLog
        const clientFor = yield* GraphNode.client
        const random = yield* SecureRandom.SecureRandom
        const encodeEdit = Schema.encodeEffect(Schema.toCodecJson(Edit))
        const encodeFlow = Schema.encodeEffect(Schema.toCodecJson(Flow))
        const decodeEdits = Schema.decodeUnknownEffect(Schema.Array(Schema.toCodecJson(Edit)))

        const past = yield* log.after(start, Number.MAX_SAFE_INTEGER)
        const graph = base.id ?? startingGraph
        const edits = yield* decodeEdits(past.filter(isEditOf(graph)).map((fact) => fact.data))
        const definition = yield* SubscriptionRef.make(replay(base, edits))
        const attempts = yield* Ref.make(HashMap.empty<MessageId, number>())

        const newId = <A>(id: Schema.Codec<A, string>) =>
          generateId(id).pipe(Effect.provideService(SecureRandom.SecureRandom, random))

        const fact = Effect.fnUntraced(function* (kind: FactKind, data: Schema.Json) {
          const id = yield* newId(FactId)
          const at = yield* DateTime.now

          return { id, at, kind, data }
        })

        const record = Effect.fn("Network.record")(function* (flow: Flow) {
          const data = yield* encodeFlow(flow).pipe(Effect.orDie)
          const entry = yield* fact(flowKind, data)
          yield* log
            .append([entry])
            .pipe(Effect.catch((error) => Effect.logError("flow not recorded in the fact log", error)))
        })

        const commit = Effect.fnUntraced(function* (flow: Flow, id: Option.Option<FactId>) {
          const data = yield* encodeFlow(flow).pipe(Effect.orDie)
          const entry = yield* fact(flowKind, data)
          yield* log.append([{ ...entry, id: Option.getOrElse(id, () => entry.id) }])
        })

        const enqueue = Effect.fn("Network.enqueue")(function* (queue: NodeName, message: Message) {
          const id = yield* Schema.decodeEffect(FactId)(message.id).pipe(Effect.orDie)
          const { at, text: item } = message
          yield* commit({ _tag: "ItemEnqueued", at, queue, item, id: message.id }, Option.some(id))
        })

        const takeNext = Effect.fn("Network.takeNext")(function* (queue: NodeName, by: NodeName) {
          const state = yield* log.state(Queue.queues)
          const item = Queue.next(state, queue)
          if (Option.isNone(item)) return item
          const at = yield* DateTime.now
          const { id, text } = item.value
          yield* commit({ _tag: "ItemTaken", at, queue, by, item: text, id }, Option.none())

          return item
        })

        const wake = Effect.fn("Network.wake")(function* (name: NodeName) {
          yield* clientFor(name)
            .Wake(undefined, { discard: true })
            .pipe(Effect.catch((error) => Effect.logWarning("node not woken", error)))
        })

        const applyEdit = Effect.fn("Network.apply")(function* (edit: Edit) {
          const next = yield* SubscriptionRef.modifyEffect(
            definition,
            Effect.fnUntraced(function* (current: Definition) {
              const changed = yield* Effect.fromResult(apply(current, edit))
              const data = yield* encodeEdit(edit).pipe(Effect.orDie)
              const entry = yield* fact(editKind, editedOn(data, graph))
              yield* log.append([entry])

              return [changed, changed] as const
            })
          )
          if (edit._tag === "AddNode") yield* wake(edit.name)

          return next
        })

        const sendAlong = Effect.fn("Network.send")(function* (from: NodeName, hop: Hop, text: string) {
          const current = yield* SubscriptionRef.get(definition)
          if (!hops(current, from).some(sameHop(hop))) {
            return yield* new NoOutlet({ from, to: hop.to, along: hop.along })
          }
          const id = yield* newId(MessageId)
          const at = yield* DateTime.now
          const message: Message = { id, from, to: hop.to, along: hop.along, at, text }
          yield* clientFor(hop.to)
            .Deliver(message, { discard: true })
            .pipe(Effect.mapError((error) => new Undelivered({ to: hop.to, reason: error._tag })))
          yield* record({ _tag: "MessageSent", at, from, to: hop.to, along: hop.along, text, id })

          return message
        })

        const takeAlong = Effect.fn("Network.take")(function* (from: NodeName, hop: Hop) {
          const current = yield* SubscriptionRef.get(definition)
          if (!hops(current, from).some(sameHop(hop))) {
            return yield* new NoOutlet({ from, to: hop.to, along: hop.along })
          }

          return yield* clientFor(hop.to)
            .Take({ by: from })
            .pipe(
              Effect.mapError((error) =>
                isUndelivered(error) ? error : new Undelivered({ to: hop.to, reason: error._tag })
              )
            )
        })

        const outletsOf = (current: Definition, from: NodeName): ReadonlyArray<Outlet> =>
          hops(current, from).flatMap((hop) =>
            Option.toArray(
              Option.map(Option.fromNullishOr(current.nodes[hop.to]), (node) => ({
                ...hop,
                kind: node._tag,
                send: (text: string) => sendAlong(from, hop, text),
                ...(isTakeable(hop, node) ? { take: () => takeAlong(from, hop) } : {})
              }))
            )
          )

        const contextFor = (name: NodeName): NodeContext => ({
          name,
          node: Effect.map(SubscriptionRef.get(definition), (current) => Option.fromNullishOr(current.nodes[name])),
          outlets: Effect.map(SubscriptionRef.get(definition), (current) => outletsOf(current, name)),
          outletChanges: SubscriptionRef.changes(definition).pipe(
            Stream.map((current) => outletsOf(current, name)),
            Stream.changesWith(sameOutlets)
          )
        })

        const attempt = (message: Message) =>
          Ref.modify(attempts, (counts) => {
            const count = Option.getOrElse(HashMap.get(counts, message.id), () => 0) + 1

            return [count, HashMap.set(counts, message.id, count)] as const
          })

        const settle = (message: Message) => Ref.update(attempts, HashMap.remove(message.id))

        const decodeFlow = Schema.decodeUnknownEffect(Schema.toCodecJson(Flow))

        const park = Effect.fn("Network.park")(function* (message: Message, tries: number) {
          const at = yield* DateTime.now
          const { id, at: sentAt, from, to, along, text } = message
          const flow: Flow = { _tag: "MessageDeadLettered", at, id, sentAt, from, to, along, text, attempts: tries }
          const data = yield* encodeFlow(flow).pipe(Effect.orDie)
          const entry = yield* fact(flowKind, data)
          yield* log.append([entry]).pipe(Effect.orDie)
          yield* settle(message)
        })

        const lastParking = Effect.fnUntraced(function* (id: MessageId) {
          const facts = yield* log.after(start, Number.MAX_SAFE_INTEGER)
          const flows = yield* Effect.forEach(facts.filter(isFlow), (entry) =>
            decodeFlow(entry.data).pipe(Effect.orDie)
          )

          return flows.filter(isParkingOf(id)).at(-1)
        })

        const resend = Effect.fn("Network.resend")(function* (id: MessageId) {
          const last = yield* lastParking(id)
          if (last?._tag !== "MessageDeadLettered") return yield* new NotParked({ id })
          const { sentAt, from, to, along, text } = last
          const current = yield* SubscriptionRef.get(definition)
          if (!hops(current, from).some(sameHop({ to, along }))) return yield* new NoOutlet({ from, to, along })
          const message: Message = { id, from, to, along, at: sentAt, text }
          yield* clientFor(to)
            .Deliver(message, { discard: true })
            .pipe(Effect.mapError((error) => new Undelivered({ to, reason: error._tag })))
          const at = yield* DateTime.now
          yield* record({ _tag: "MessageResent", at, id, to })

          return message
        })

        return Network.of({
          definition,
          apply: applyEdit,
          record,
          wake,
          contextFor,
          attempt,
          settle,
          park,
          resend,
          enqueue,
          takeNext
        })
      })
    )
}

export const nodeName = (entityId: string) => Schema.decodeEffect(NodeName)(entityId).pipe(Effect.orDie)
