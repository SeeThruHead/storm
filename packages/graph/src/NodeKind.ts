import { Actor } from "@storm/kernel/Actor.ts"
import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { FactUnrecorded } from "@storm/primitives/FactLog.ts"
import { Context, Effect, Layer, Schema } from "effect"
import type { Option, Scope, Stream } from "effect"
import { EdgeKind } from "./Definition.ts"
import type { EventRefused, NewEvent } from "./Events.ts"
import type { EventRecorded } from "./Flow.ts"
import type { Node, NodeKind } from "./Definition.ts"
import type { QueueItem } from "./Queue.ts"

export const Message = Schema.Struct({
  id: MessageId,
  from: NodeName,
  to: NodeName,
  along: EdgeKind,
  at: Schema.DateTimeUtc,
  text: Schema.NonEmptyString,
  sender: Schema.optionalKey(Actor),
  resent: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThan(0)))
})

export type Message = typeof Message.Type

export const hopName = (message: Message): string => `${message.from} to ${message.to}`
export const deliveryKey = (message: Message): string => `${message.id}/${message.resent ?? 0}`

export const signedBy = (sender: Actor | undefined): { readonly sender?: Actor } =>
  sender === undefined ? {} : { sender }

export class NoOutlet extends Schema.TaggedError<NoOutlet, { readonly brand: unique symbol }>()("NoOutlet", {
  from: NodeName,
  to: NodeName,
  along: EdgeKind
}) {}

export class Undelivered extends Schema.TaggedError<Undelivered, { readonly brand: unique symbol }>()("Undelivered", {
  to: NodeName,
  reason: Schema.String
}) {}

export class NotAWindow extends Schema.TaggedError<NotAWindow, { readonly brand: unique symbol }>()("NotAWindow", {
  node: NodeName
}) {}

export class Unconnected extends Schema.TaggedError<Unconnected, { readonly brand: unique symbol }>()("Unconnected", {
  window: NodeName
}) {}

export const WindowRefused = Schema.Union([NotAWindow, Unconnected, NoOutlet, Undelivered, FactUnrecorded])

export type WindowRefused = typeof WindowRefused.Type

export type Outlet = {
  readonly to: NodeName
  readonly along: EdgeKind
  readonly kind: NodeKind
  readonly send: (text: string, sender?: Actor) => Effect.Effect<Message, NoOutlet | Undelivered | FactUnrecorded>
  readonly take?: () => Effect.Effect<Option.Option<QueueItem>, NoOutlet | Undelivered>
}

export type NodeContext = {
  readonly name: NodeName
  readonly node: Effect.Effect<Option.Option<Node>>
  readonly outlets: Effect.Effect<ReadonlyArray<Outlet>>
  readonly outletChanges: Stream.Stream<ReadonlyArray<Outlet>>
  readonly record: (event: NewEvent) => Effect.Effect<EventRecorded, EventRefused | FactUnrecorded>
  readonly progressed: Effect.Effect<void>
}

export type Behaviour<R = never> = {
  readonly up?: (context: NodeContext) => Effect.Effect<void, never, R | Scope.Scope>
  readonly receive: (context: NodeContext, message: Message) => Effect.Effect<void, never, R>
}

export const quiet: Behaviour = { receive: () => Effect.void }

const isMember =
  (message: Message) =>
  (outlet: Outlet): boolean =>
    outlet.to !== message.from && outlet.kind !== "Channel"

const oneEach = (outlets: ReadonlyArray<Outlet>): ReadonlyArray<Outlet> =>
  outlets.filter((outlet, index) => outlets.findIndex((other) => other.to === outlet.to) === index)

export const room: Behaviour = {
  receive: Effect.fnUntraced(function* (context: NodeContext, message: Message) {
    const outlets = yield* context.outlets
    yield* Effect.forEach(oneEach(outlets.filter(isMember(message))), (outlet) =>
      outlet.send(message.text).pipe(Effect.catch((error) => Effect.logWarning("room post not passed on", error)))
    )
  })
}

const providing =
  <R>(context: Context.Context<R>) =>
  (behaviour: Behaviour<R>): Behaviour => {
    const up = behaviour.up

    return {
      ...(up ? { up: (node: NodeContext) => Effect.provide(up(node), context) } : {}),
      receive: (node, message) => Effect.provide(behaviour.receive(node, message), context)
    }
  }

export class NodeKinds extends Context.Service<NodeKinds, { readonly of: (kind: NodeKind) => Behaviour }>()(
  "@storm/graph/NodeKinds"
) {
  static readonly layer = <R = never>(kinds: Partial<Record<NodeKind, Behaviour<R>>>) =>
    Layer.effect(
      NodeKinds,
      Effect.gen(function* () {
        const context = yield* Effect.context<R>()
        const known: Partial<Record<NodeKind, Behaviour<R>>> = { Channel: room, ...kinds }
        const provide = providing(context)

        return NodeKinds.of({
          of: (kind) => {
            const behaviour = known[kind]

            return behaviour === undefined ? quiet : provide(behaviour)
          }
        })
      })
    )
}

export class NotParked extends Schema.TaggedError<NotParked, { readonly brand: unique symbol }>()("NotParked", {
  id: MessageId
}) {}

export class NotHolder extends Schema.TaggedError<NotHolder, { readonly brand: unique symbol }>()("NotHolder", {
  queue: NodeName,
  id: MessageId,
  by: NodeName
}) {}
