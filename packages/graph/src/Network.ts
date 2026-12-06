import { FactId, MessageId, NodeName, generateId } from "@storm/kernel/Ids.ts"
import { FactKind, start } from "@storm/primitives/Fact.ts"
import type { StoredFact } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import type { FactLogUnavailable } from "@storm/primitives/FactLog.ts"
import { Context, DateTime, Effect, Layer, Option, Result, Schema, Stream, SubscriptionRef } from "effect"
import { SecureRandom } from "effect/crypto"
import type { Definition } from "./Definition.ts"
import { Edit, apply } from "./Edit.ts"
import type { EditRefused } from "./Edit.ts"
import { Flow } from "./Flow.ts"
import { GraphNode } from "./Mailbox.ts"
import { NoOutlet, Undelivered } from "./NodeKind.ts"
import type { Message, NodeContext, Outlet } from "./NodeKind.ts"
import { hops } from "./Route.ts"

export const flowKind = FactKind.make("graph.flow")

export const editKind = FactKind.make("graph.edited")

const outletsOf = (definition: Definition, name: NodeName): ReadonlyArray<Outlet> =>
  hops(definition, name).flatMap((hop) =>
    Option.toArray(Option.map(Option.fromNullishOr(definition.nodes[hop.to]), (node) => ({ ...hop, kind: node._tag })))
  )

const sameOutlets = (left: ReadonlyArray<Outlet>, right: ReadonlyArray<Outlet>): boolean =>
  left.length === right.length && left.every((outlet, index) => outlet.to === right[index]?.to)

const replay = (base: Definition, edits: ReadonlyArray<Edit>): Definition =>
  edits.reduce((definition, edit) => Result.getOrElse(apply(definition, edit), () => definition), base)

const isEdit = (fact: StoredFact): boolean => fact.kind === editKind

export const isFlow = (fact: StoredFact): boolean => fact.kind === flowKind

export class Network extends Context.Service<
  Network,
  {
    readonly definition: SubscriptionRef.SubscriptionRef<Definition>
    readonly apply: (edit: Edit) => Effect.Effect<Definition, EditRefused | FactLogUnavailable>
    readonly send: (from: NodeName, to: NodeName, text: string) => Effect.Effect<Message, NoOutlet | Undelivered>
    readonly record: (flow: Flow) => Effect.Effect<void>
    readonly wake: (name: NodeName) => Effect.Effect<void>
    readonly contextFor: (name: NodeName) => NodeContext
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
        const edits = yield* decodeEdits(past.filter(isEdit).map((fact) => fact.data))
        const definition = yield* SubscriptionRef.make(replay(base, edits))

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
              const entry = yield* fact(editKind, data)
              yield* log.append([entry])

              return [changed, changed] as const
            })
          )
          if (edit._tag === "AddNode") yield* wake(edit.name)

          return next
        })

        const send = Effect.fn("Network.send")(function* (from: NodeName, to: NodeName, text: string) {
          const current = yield* SubscriptionRef.get(definition)
          const hop = hops(current, from).find((candidate) => candidate.to === to)
          if (hop === undefined) return yield* new NoOutlet({ from, to })
          const id = yield* newId(MessageId)
          const at = yield* DateTime.now
          const message: Message = { id, from, to, along: hop.along, at, text }
          yield* clientFor(to)
            .Deliver(message, { discard: true })
            .pipe(Effect.mapError((error) => new Undelivered({ to, reason: error._tag })))
          yield* record({ _tag: "MessageSent", at, from, to, along: hop.along, text })

          return message
        })

        const contextFor = (name: NodeName): NodeContext => ({
          name,
          node: Effect.map(SubscriptionRef.get(definition), (current) => Option.fromNullishOr(current.nodes[name])),
          outlets: Effect.map(SubscriptionRef.get(definition), (current) => outletsOf(current, name)),
          outletChanges: SubscriptionRef.changes(definition).pipe(
            Stream.map((current) => outletsOf(current, name)),
            Stream.changesWith(sameOutlets)
          ),
          send: (to, text) => send(name, to, text)
        })

        return Network.of({ definition, apply: applyEdit, send, record, wake, contextFor })
      })
    )
}

export const nodeName = (entityId: string) => Schema.decodeEffect(NodeName)(entityId).pipe(Effect.orDie)
