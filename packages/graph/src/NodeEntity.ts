import { DateTime, Duration, Effect, Option } from "effect"
import { Entity } from "effect/cluster"
import { GraphNode } from "./Mailbox.ts"
import { Network, maxAttempts, nodeName } from "./Network.ts"
import { NodeKinds, quiet } from "./NodeKind.ts"
import type { Message } from "./NodeKind.ts"

export const layer = GraphNode.toLayer(
  Effect.gen(function* () {
    const address = yield* Entity.CurrentAddress
    const network = yield* Network
    const kinds = yield* NodeKinds
    const name = yield* nodeName(address.entityId)
    const context = network.contextFor(name)
    const node = yield* context.node
    const behaviour = Option.match(node, { onNone: () => quiet, onSome: (found) => kinds.of(found._tag) })

    const deadLetter = Effect.fnUntraced(function* (message: Message, attempts: number) {
      const at = yield* DateTime.now
      const { from, to, along, text } = message
      yield* network.record({ _tag: "MessageDeadLettered", at, from, to, along, text, attempts })
      yield* network.settle(message)
    })

    const deliver = Effect.fn("GraphNode.deliver")(function* (message: Message) {
      const attempts = yield* network.attempt(message)
      if (attempts > maxAttempts) return yield* deadLetter(message, attempts - 1)
      yield* behaviour.receive(context, message)
      yield* network.settle(message)
    })

    yield* behaviour.up?.(context) ?? Effect.void
    const upAt = yield* DateTime.now
    yield* network.record({ _tag: "NodeUp", at: upAt, node: name })
    yield* Effect.addFinalizer(() =>
      Effect.flatMap(DateTime.now, (at) => network.record({ _tag: "NodeAsleep", at, node: name }))
    )

    return GraphNode.of({
      Deliver: ({ payload }) => deliver(payload),
      Wake: () => Effect.void
    })
  }),
  { maxIdleTime: Duration.infinity }
)
