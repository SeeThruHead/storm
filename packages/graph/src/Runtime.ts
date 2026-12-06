import type { NodeName } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { Array as Arr, Effect, Layer, Option, Schema, Stream, SubscriptionRef } from "effect"
import { slicesOf } from "./Definition.ts"
import type { Definition, Mapping, Node, Processes } from "./Definition.ts"
import { EditRefused } from "./Edit.ts"
import type { Edit } from "./Edit.ts"
import { Flow, isFlow } from "./Flow.ts"
import { Graph } from "./Graph.ts"
import * as NodeEntity from "./NodeEntity.ts"
import { Network, nodeName } from "./Network.ts"
import { NotAWindow, Unconnected } from "./NodeKind.ts"
import { expand } from "./Preset.ts"

export type Options = {
  readonly graph: Definition
  readonly owner: NodeName
  readonly mapping: Mapping
  readonly processes: Processes
}

const isWindow = (node: Node): boolean => node._tag === "Window"

const unsaved = (edit: Edit) => new EditRefused({ edit, message: "The edit could not be saved, so it was not made." })

const live = (options: Options) =>
  Layer.effect(
    Graph,
    Effect.gen(function* () {
      const network = yield* Network
      const log = yield* FactLog
      const decodeFlow = Schema.decodeUnknownEffect(Schema.toCodecJson(Flow))
      const current = yield* SubscriptionRef.get(network.definition)
      const names = yield* Effect.forEach(Object.keys(current.nodes), nodeName)
      yield* Effect.forEach(names, network.wake)

      const sendFromWindow = Effect.fn("Graph.sendFromWindow")(function* (window: NodeName, text: string) {
        const context = network.contextFor(window)
        const node = yield* context.node
        if (!Option.exists(node, isWindow)) return yield* new NotAWindow({ node: window })
        const outlets = yield* context.outlets
        if (!Arr.isReadonlyArrayNonEmpty(outlets)) return yield* new Unconnected({ window })

        return yield* Effect.forEach(outlets, (outlet) => outlet.send(text))
      })

      const sendFromWindowTo = Effect.fn("Graph.sendFromWindowTo")(function* (
        window: NodeName,
        to: NodeName,
        text: string
      ) {
        const context = network.contextFor(window)
        const node = yield* context.node
        if (!Option.exists(node, isWindow)) return yield* new NotAWindow({ node: window })
        const outlets = yield* context.outlets
        const outlet = yield* Effect.fromOption(Arr.findFirst(outlets, (one) => one.to === to)).pipe(
          Effect.mapError(() => new Unconnected({ window }))
        )

        return yield* outlet.send(text)
      })

      return Graph.of({
        definition: SubscriptionRef.get(network.definition),
        definitionChanges: SubscriptionRef.changes(network.definition),
        slices: Effect.map(SubscriptionRef.get(network.definition), (definition) =>
          slicesOf(definition, options.processes)
        ),
        mapping: Effect.succeed(options.mapping),
        processes: Effect.succeed(options.processes),
        apply: (edit: Edit) =>
          network.apply(edit).pipe(Effect.mapError((error) => (error._tag === "EditRefused" ? error : unsaved(edit)))),
        flow: log.appended.pipe(
          Stream.filter(isFlow),
          Stream.mapEffect((fact) => decodeFlow(fact.data).pipe(Effect.orDie))
        ),
        sendFromWindow,
        sendFromWindowTo
      })
    })
  )

export const layer = (options: Options) =>
  live(options).pipe(
    Layer.provide(NodeEntity.layer),
    Layer.provideMerge(Network.layer(expand(options.graph, options.processes, options.owner)))
  )
