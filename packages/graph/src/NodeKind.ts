import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { Context, Effect, Layer, Schema } from "effect"
import type { Option, Scope, Stream } from "effect"
import { EdgeKind } from "./Definition.ts"
import type { Node, NodeKind } from "./Definition.ts"

export const Message = Schema.Struct({
  id: MessageId,
  from: NodeName,
  to: NodeName,
  along: EdgeKind,
  at: Schema.DateTimeUtc,
  text: Schema.NonEmptyString
})
export type Message = typeof Message.Type

export type Outlet = { readonly to: NodeName; readonly along: EdgeKind; readonly kind: NodeKind }

export class NoOutlet extends Schema.TaggedError<NoOutlet, { readonly brand: unique symbol }>()("NoOutlet", {
  from: NodeName,
  to: NodeName
}) {}

export class Undelivered extends Schema.TaggedError<Undelivered, { readonly brand: unique symbol }>()("Undelivered", {
  to: NodeName,
  reason: Schema.String
}) {}

export type NodeContext = {
  readonly name: NodeName
  readonly node: Effect.Effect<Option.Option<Node>>
  readonly outlets: Effect.Effect<ReadonlyArray<Outlet>>
  readonly outletChanges: Stream.Stream<ReadonlyArray<Outlet>>
  readonly send: (to: NodeName, text: string) => Effect.Effect<Message, NoOutlet | Undelivered>
}

export type Behaviour = {
  readonly up?: (context: NodeContext) => Effect.Effect<void, never, Scope.Scope>
  readonly receive: (context: NodeContext, message: Message) => Effect.Effect<void>
}

export const quiet: Behaviour = { receive: () => Effect.void }

const isMember =
  (message: Message) =>
  (outlet: Outlet): boolean =>
    outlet.to !== message.from && outlet.kind !== "Channel"

const memberNames = (outlets: ReadonlyArray<Outlet>, message: Message): ReadonlyArray<NodeName> => [
  ...new Set(outlets.filter(isMember(message)).map((outlet) => outlet.to))
]

export const room: Behaviour = {
  receive: Effect.fnUntraced(function* (context: NodeContext, message: Message) {
    const outlets = yield* context.outlets
    yield* Effect.forEach(memberNames(outlets, message), (member) =>
      context
        .send(member, message.text)
        .pipe(Effect.catch((error) => Effect.logWarning("room post not passed on", error)))
    )
  })
}

export class NodeKinds extends Context.Service<NodeKinds, { readonly of: (kind: NodeKind) => Behaviour }>()(
  "@storm/graph/NodeKinds"
) {
  static readonly layer = (kinds: Partial<Record<NodeKind, Behaviour>>) => {
    const known: Partial<Record<NodeKind, Behaviour>> = { Channel: room, ...kinds }

    return Layer.succeed(NodeKinds, NodeKinds.of({ of: (kind) => known[kind] ?? quiet }))
  }
}
