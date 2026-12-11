import * as Performance from "@storm/framework/Performance.ts"
import type { Actor } from "@storm/kernel/Actor.ts"
import { FactId, MessageId, NodeName, generateId } from "@storm/kernel/Ids.ts"
import type { StoredFact } from "@storm/primitives/Fact.ts"
import { start } from "@storm/primitives/Fact.ts"
import type { FactKind } from "@storm/primitives/Fact.ts"
import { FactLog, appendSurely } from "@storm/primitives/FactLog.ts"
import type { FactLogUnavailable, FactUnrecorded } from "@storm/primitives/FactLog.ts"
import {
  Context,
  DateTime,
  Effect,
  HashMap,
  Layer,
  Option,
  Predicate,
  Result,
  Schema,
  Semaphore,
  Stream,
  SubscriptionRef,
  SynchronizedRef
} from "effect"
import { SecureRandom } from "effect/crypto"
import { type Definition, type Lease, Node } from "./Definition.ts"
import { Edit, applyAll } from "./Edit.ts"
import type { NewEvent } from "./Events.ts"
import { recordedEvent } from "./Taxonomy.ts"
import type { EditRefused } from "./Edit.ts"
import { Flow, type MessageDeadLettered, type MessageResent, flowKind, isFlow } from "./Flow.ts"
import { editMadeKind, editOf, encodeEditMade } from "./GraphFacts.ts"
import { GraphNode } from "./Mailbox.ts"
import { NoOutlet, NotHolder, NotParked, Undelivered, hopName, signedBy } from "./NodeKind.ts"
import type { Message, NodeContext, Outlet } from "./NodeKind.ts"
import { hops } from "./Route.ts"
import type { Hop } from "./Route.ts"
import * as Queue from "./Queue.ts"
import type { QueueItem } from "./Queue.ts"
import { DeliveryTries } from "./TriesRepo.ts"
import { Leases } from "./Leases.ts"

export { editKind } from "./GraphFacts.ts"

export const maxAttempts = 3

const sameOutlet = (left: Outlet, right: Outlet | undefined): boolean =>
  left.to === right?.to && left.along === right.along

const sameOutlets = (left: ReadonlyArray<Outlet>, right: ReadonlyArray<Outlet>): boolean =>
  left.length === right.length && left.every((outlet, index) => sameOutlet(outlet, right[index]))

const sameHop =
  (hop: Hop) =>
  (other: Hop): boolean =>
    other.to === hop.to && other.along === hop.along

const replayed = (definition: Definition, fact: StoredFact): Definition =>
  Option.match(editOf(fact), {
    onNone: () => definition,
    onSome: (edit) => Result.getOrElse(applyAll(definition, [edit]), () => definition)
  })

const isAddNode = Edit.isAnyOf(["AddNode"])

const isQueue = Node.isAnyOf(["Queue"])

const isTakeable = (hop: Hop, node: Node): boolean => hop.along === "takes" && isQueue(node)

const isParking = Flow.isAnyOf(["MessageDeadLettered", "MessageResent"])

const isDeadLettered = Flow.isAnyOf(["MessageDeadLettered"])

const isResent = Flow.isAnyOf(["MessageResent"])

const isParkingOf =
  (id: MessageId) =>
  (flow: Flow): flow is MessageDeadLettered | MessageResent =>
    isParking(flow) && flow.id === id

const mayRelease = (hold: Queue.Hold, by: NodeName, owner: NodeName): boolean => hold.holder === by || by === owner

const leaseOf = (definition: Definition, queue: NodeName): Option.Option<Lease> => {
  const node = Option.filter(Option.fromNullishOr(definition.nodes[queue]), isQueue)

  return Option.flatMap(node, (found) => Option.fromNullishOr(found.lease))
}

const untilFor = (definition: Definition, queue: NodeName, at: DateTime.Utc): { readonly until?: DateTime.Utc } =>
  Option.match(leaseOf(definition, queue), {
    onNone: () => ({}),
    onSome: (lease) => ({ until: DateTime.addDuration(at, lease) })
  })

export class Network extends Context.Service<
  Network,
  {
    readonly definition: SubscriptionRef.SubscriptionRef<Definition>
    readonly apply: (
      edits: ReadonlyArray<Edit>,
      by: Actor
    ) => Effect.Effect<Definition, EditRefused | FactLogUnavailable>
    readonly record: (flow: Flow) => Effect.Effect<void, FactUnrecorded>
    readonly wake: (name: NodeName) => Effect.Effect<void>
    readonly contextFor: (name: NodeName) => NodeContext
    readonly attempt: (message: Message) => Effect.Effect<number>
    readonly forgive: (message: Message) => Effect.Effect<void>
    readonly settle: (message: Message) => Effect.Effect<void>
    readonly park: (message: Message, attempts: number) => Effect.Effect<void, FactUnrecorded>
    readonly enqueue: (queue: NodeName, message: Message) => Effect.Effect<void, FactLogUnavailable>
    readonly takeNext: (queue: NodeName, by: NodeName) => Effect.Effect<Option.Option<QueueItem>, FactLogUnavailable>
    readonly release: (
      queue: NodeName,
      id: MessageId,
      by: NodeName
    ) => Effect.Effect<void, NotHolder | FactLogUnavailable>
    readonly resend: (
      id: MessageId
    ) => Effect.Effect<Message, NotParked | NoOutlet | Undelivered | FactLogUnavailable | FactUnrecorded>
  }
>()("@storm/graph/Network") {
  static readonly layer = (base: Definition, owner: NodeName) =>
    Layer.effect(
      Network,
      Effect.gen(function* () {
        const log = yield* FactLog
        const clientFor = yield* GraphNode.client
        const random = yield* SecureRandom.SecureRandom
        const encodeFlow = Schema.encodeEffect(Schema.toCodecJson(Flow))

        const replayedBase = yield* log.facts(start).pipe(Stream.runFold(() => base, replayed))
        const definition = yield* SubscriptionRef.make(replayedBase)
        const deliveryTries = yield* DeliveryTries
        const leases = yield* Leases

        const inboundLanes = yield* SynchronizedRef.make(HashMap.empty<NodeName, Semaphore.Semaphore>())

        const inboundTo = (to: NodeName) =>
          SynchronizedRef.modifyEffect(inboundLanes, (all) =>
            Option.match(HashMap.get(all, to), {
              onSome: (lane) => Effect.succeed([lane, all] as const),
              onNone: () => Effect.map(Semaphore.make(1), (lane) => [lane, HashMap.set(all, to, lane)] as const)
            })
          )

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
          yield* Effect.annotateCurrentSpan({ "storm.flow": flow._tag, "storm.fact": entry.id })
          yield* appendSurely(log, [entry])
        })

        const commit = Effect.fnUntraced(function* (flow: Flow, id: Option.Option<FactId>) {
          const data = yield* encodeFlow(flow).pipe(Effect.orDie)
          const entry = yield* fact(flowKind, data)
          yield* log.append([{ ...entry, id: Option.getOrElse(id, () => entry.id) }])
        })

        const enqueue = Effect.fn("Network.enqueue")(function* (queue: NodeName, message: Message) {
          const id = yield* Schema.decodeEffect(FactId)(message.id).pipe(Effect.orDie)
          const { at, text: item } = message
          yield* commit(Flow.cases.ItemEnqueued.make({ at, queue, item, id: message.id }), Option.some(id))
        })

        const takeNext = Effect.fn("Network.takeNext")(function* (queue: NodeName, by: NodeName) {
          const state = yield* log.state(Queue.queues)
          const item = Queue.next(state, queue)

          if (Option.isNone(item)) return item
          const at = yield* DateTime.now
          const { id, text } = item.value
          const current = yield* SubscriptionRef.get(definition)
          const until = untilFor(current, queue, at)
          yield* commit(Flow.cases.ItemTaken.make({ at, queue, by, item: text, id, ...until }), Option.none())

          return item
        })

        const release = Effect.fn("Network.release")(function* (queue: NodeName, id: MessageId, by: NodeName) {
          const state = yield* log.state(Queue.queues)
          const hold = Option.filter(Queue.holdOf(state, queue, id), (found) => mayRelease(found, by, owner))

          if (Option.isNone(hold)) return yield* new NotHolder({ queue, id, by })
          const at = yield* DateTime.now
          const { item, holder } = hold.value
          yield* commit(Flow.cases.ItemReleased.make({ at, queue, holder, by, item: item.text, id }), Option.none())
        })

        const wake = Effect.fn("Network.wake")(function* (name: NodeName) {
          yield* clientFor(name)
            .Wake(undefined, { discard: true })
            .pipe(Effect.catch((error) => Effect.logWarning("node not woken", error)))
        })

        const applyEdits = Effect.fn("Network.apply")(function* (edits: ReadonlyArray<Edit>, by: Actor) {
          const next = yield* SubscriptionRef.modifyEffect(
            definition,
            Effect.fnUntraced(function* (current: Definition) {
              const changed = yield* Effect.fromResult(applyAll(current, edits))

              const entries = yield* Effect.forEach(edits, (edit) =>
                encodeEditMade({ edit, by }).pipe(
                  Effect.orDie,
                  Effect.flatMap((data) => fact(editMadeKind, data))
                )
              )

              yield* log.append(entries)

              return [changed, changed] as const
            })
          )

          yield* Effect.forEach(edits.filter(isAddNode), (edit) => wake(edit.name))

          return next
        })

        const undelivered = Effect.fnUntraced(function* (message: Message, reason: string) {
          const at = yield* DateTime.now
          yield* Performance.abandoned(message.id)
          yield* record(Flow.cases.MessageUndelivered.make({ at, id: message.id, to: message.to, reason }))

          return yield* new Undelivered({ to: message.to, reason })
        })

        const delivered = (message: Message) =>
          clientFor(message.to)
            .Deliver(message, { discard: true })
            .pipe(Effect.catch((error) => undelivered(message, error._tag)))

        const recordedAndDelivered = Effect.fnUntraced(function* (
          from: NodeName,
          hop: Hop,
          letter: { readonly text: string; readonly sender?: Actor }
        ) {
          const id = yield* newId(MessageId)
          const at = yield* DateTime.now
          const signed = signedBy(letter.sender)
          const { text } = letter
          const message: Message = { id, from, to: hop.to, along: hop.along, at, text, ...signed }
          yield* record(Flow.cases.MessageSent.make({ at, from, to: hop.to, along: hop.along, text, id, ...signed }))
          yield* Performance.departed("hop", hopName(message), message.id, at)
          yield* delivered(message)

          return message
        })

        const sendAlong = Effect.fn("Network.send")(function* (from: NodeName, hop: Hop, text: string, sender?: Actor) {
          const current = yield* SubscriptionRef.get(definition)

          if (!hops(current, from).some(sameHop(hop))) {
            return yield* new NoOutlet({ from, to: hop.to, along: hop.along })
          }

          const lane = yield* inboundTo(hop.to)

          return yield* lane.withPermit(recordedAndDelivered(from, hop, { text, ...signedBy(sender) }))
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
                Predicate.isTagged(error, "Undelivered") ? error : new Undelivered({ to: hop.to, reason: error._tag })
              )
            )
        })

        const outletsOf = (current: Definition, from: NodeName): ReadonlyArray<Outlet> =>
          hops(current, from).flatMap((hop) =>
            Option.toArray(
              Option.map(Option.fromNullishOr(current.nodes[hop.to]), (node) => ({
                ...hop,
                kind: node._tag,
                send: (text: string, sender?: Actor) => sendAlong(from, hop, text, sender),
                ...(isTakeable(hop, node) ? { take: () => takeAlong(from, hop) } : {})
              }))
            )
          )

        const contextFor = (name: NodeName): NodeContext => ({
          name,
          progressed: leases.progressed(name),
          node: Effect.map(SubscriptionRef.get(definition), (current) => Option.fromNullishOr(current.nodes[name])),
          outlets: Effect.map(SubscriptionRef.get(definition), (current) => outletsOf(current, name)),
          outletChanges: SubscriptionRef.changes(definition).pipe(
            Stream.map((current) => outletsOf(current, name)),
            Stream.changesWith(sameOutlets)
          ),
          record: (event: NewEvent) =>
            SubscriptionRef.get(definition).pipe(
              Effect.flatMap((current) => recordedEvent(current, name, event)),
              Effect.provideService(SecureRandom.SecureRandom, random),
              Effect.tap(record)
            )
        })

        const attempt = (message: Message) => deliveryTries.tried(message.id)

        const settle = (message: Message) => deliveryTries.settled(message.id)

        const forgive = (message: Message) => deliveryTries.forgiven(message.id)

        const decodeFlow = Schema.decodeUnknownEffect(Schema.toCodecJson(Flow))

        const park = Effect.fn("Network.park")(function* (message: Message, tries: number) {
          const at = yield* DateTime.now
          const { id, at: sentAt, from, to, along, text } = message
          yield* record(Flow.cases.MessageDeadLettered.make({ at, id, sentAt, from, to, along, text, attempts: tries }))
          yield* settle(message)
        })

        const parkingsOf = Effect.fnUntraced(function* (id: MessageId) {
          const parkings = yield* log.facts(start).pipe(
            Stream.filter(isFlow),
            Stream.mapEffect((entry) => decodeFlow(entry.data).pipe(Effect.orDie)),
            Stream.filter(isParkingOf(id)),
            Stream.runCollect
          )

          return Array.from(parkings)
        })

        const resend = Effect.fn("Network.resend")(function* (id: MessageId) {
          const parkings = yield* parkingsOf(id)
          const last = parkings.at(-1)

          if (last === undefined || !isDeadLettered(last)) return yield* new NotParked({ id })
          const { sentAt, from, to, along, text } = last
          const current = yield* SubscriptionRef.get(definition)

          if (!hops(current, from).some(sameHop({ to, along }))) return yield* new NoOutlet({ from, to, along })
          const resent = parkings.filter(isResent).length + 1
          const message: Message = { id, from, to, along, at: sentAt, text, resent }
          const at = yield* DateTime.now
          yield* record(Flow.cases.MessageResent.make({ at, id, to }))
          yield* delivered(message)

          return message
        })

        return Network.of({
          definition,
          apply: applyEdits,
          record,
          wake,
          contextFor,
          attempt,
          forgive,
          settle,
          park,
          resend,
          enqueue,
          takeNext,
          release
        })
      })
    )
}

export const nodeName = (entityId: string) => Schema.decodeEffect(NodeName)(entityId).pipe(Effect.orDie)
