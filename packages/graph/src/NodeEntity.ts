import type { NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Duration, Effect, Option } from "effect"
import { Entity } from "effect/cluster"
import * as Performance from "@storm/framework/Performance.ts"
import { Node } from "./Definition.ts"
import { Flow } from "./Flow.ts"
import { GraphNode } from "./Mailbox.ts"
import { Network, maxAttempts, nodeName } from "./Network.ts"
import { NodeKinds, Undelivered, hopName, quiet } from "./NodeKind.ts"
import type { Behaviour, Message } from "./NodeKind.ts"
import type { FactUnrecorded } from "@storm/primitives/FactLog.ts"

const isQueue = (node: Option.Option<Node>): boolean => Option.exists(node, Node.isAnyOf(["Queue"]))

const queueing = (network: typeof Network.Service, queue: NodeName): Behaviour => ({
  receive: (_, message) => network.enqueue(queue, message).pipe(Effect.orDie)
})

export const layer = GraphNode.toLayer(
  Effect.gen(function* () {
    const address = yield* Entity.CurrentAddress
    const network = yield* Network
    const kinds = yield* NodeKinds
    const name = yield* nodeName(address.entityId)
    const context = network.contextFor(name)
    const node = yield* context.node
    const queue = isQueue(node)

    const behaviour = queue
      ? queueing(network, name)
      : Option.match(node, { onNone: () => quiet, onSome: (found) => kinds.of(found._tag) })

    const opened = Effect.fnUntraced(function* (message: Message) {
      const at = yield* DateTime.now
      yield* network.record(Flow.cases.LetterOpened.make({ at, id: message.id, node: name }))
      yield* Performance.arrived("hop", hopName(message), message.id, message.at)
    })

    const parked = (message: Message, tries: number) =>
      Effect.andThen(Performance.abandoned(message.id), network.park(message, tries))

    const forgivingUnrecorded = <A, E>(work: Effect.Effect<A, E | FactUnrecorded>, message: Message) =>
      work.pipe(
        Effect.catchTag("FactUnrecorded", (unrecorded) =>
          Effect.andThen(network.forgive(message), Effect.die(unrecorded))
        ),
        Effect.orDie
      )

    const deliver = Effect.fn("GraphNode.deliver")(function* (message: Message) {
      yield* Effect.annotateCurrentSpan({ "storm.node": name, "storm.message": message.id })
      const attempts = yield* network.attempt(message)

      if (attempts > maxAttempts) return yield* parked(message, attempts - 1)

      if (attempts === 1) yield* opened(message)
      yield* behaviour.receive(context, message)
      yield* network.settle(message)
    }, forgivingUnrecorded)

    const take = (by: NodeName) =>
      queue
        ? network.takeNext(name, by).pipe(Effect.mapError((error) => new Undelivered({ to: name, reason: error._tag })))
        : Effect.succeedNone

    const upAt = yield* DateTime.now
    yield* network.record(Flow.cases.NodeUp.make({ at: upAt, node: name })).pipe(Effect.orDie)
    yield* behaviour.up?.(context) ?? Effect.void
    yield* Effect.addFinalizer(() =>
      Effect.flatMap(DateTime.now, (at) => network.record(Flow.cases.NodeAsleep.make({ at, node: name }))).pipe(
        Effect.orDie
      )
    )

    return GraphNode.of({
      Deliver: ({ payload }) => deliver(payload),
      Wake: () => Effect.void,
      Take: ({ payload }) => take(payload.by)
    })
  }),
  { maxIdleTime: Duration.infinity }
)
