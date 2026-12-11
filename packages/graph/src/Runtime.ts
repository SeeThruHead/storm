import { FactId, generateId } from "@storm/kernel/Ids.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { start } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { Array as Arr, DateTime, Effect, Layer, Option, Predicate, Schema, Stream, SubscriptionRef } from "effect"
import { SecureRandom } from "effect/crypto"
import { MappingUnsaved, Node, slicesOf } from "./Definition.ts"
import type { Definition, Mapping, Processes } from "./Definition.ts"
import { EditRefused } from "./Edit.ts"
import type { Edit } from "./Edit.ts"
import { Flow, isFlow } from "./Flow.ts"
import { encodeMappingSet, mappingOf, mappingSetKind } from "./GraphFacts.ts"
import { everyTime, Graph } from "./Graph.ts"
import type { EachEdge } from "./Graph.ts"
import * as NodeEntity from "./NodeEntity.ts"
import { Network, nodeName } from "./Network.ts"
import { Leases } from "./Leases.ts"
import type { Actor } from "@storm/kernel/Actor.ts"
import { NotAWindow, Unconnected } from "./NodeKind.ts"
import { expand } from "./Preset.ts"
import * as Recent from "./Recent.ts"
import * as Waiting from "./Waiting.ts"

const decodeFlowOption = Schema.decodeUnknownOption(Schema.toCodecJson(Flow))

import { markedEvent, taxonomyOf } from "./Taxonomy.ts"
import type { MarkRequest } from "./Taxonomy.ts"

export type Options = {
  readonly graph: Definition
  readonly owner: NodeName
  readonly mapping: Mapping
  readonly processes: Processes
}

const isWindow = Node.isAnyOf(["Window"])

const unsaved = (edits: Arr.NonEmptyReadonlyArray<Edit>) =>
  new EditRefused({ edit: Arr.headNonEmpty(edits), message: "The edit could not be saved, so it was not made." })

const live = (options: Options) =>
  Layer.effect(
    Graph,
    Effect.gen(function* () {
      const network = yield* Network
      const log = yield* FactLog
      const decodeFlow = Schema.decodeUnknownEffect(Schema.toCodecJson(Flow))
      const random = yield* SecureRandom.SecureRandom

      const lastMapping = yield* log
        .facts(start)
        .pipe(Stream.map(mappingOf), Stream.filter(Option.isSome), Stream.runLast, Effect.map(Option.flatten))

      const mapping = yield* SubscriptionRef.make(Option.getOrElse(lastMapping, () => options.mapping))

      const setMapping = Effect.fn("Graph.setMapping")(function* (next: Mapping, by: Actor) {
        const id = yield* generateId(FactId).pipe(Effect.provideService(SecureRandom.SecureRandom, random))
        const at = yield* DateTime.now
        const data = yield* encodeMappingSet({ mapping: next, by }).pipe(Effect.orDie)
        yield* log
          .append([{ id, at, kind: mappingSetKind, data }])
          .pipe(
            Effect.mapError(
              () => new MappingUnsaved({ message: "The mapping could not be saved, so it was not changed." })
            )
          )
        yield* SubscriptionRef.set(mapping, next)

        return next
      })

      const mark = Effect.fn("Graph.mark")(function* (request: MarkRequest, marker: Actor) {
        const definition = yield* SubscriptionRef.get(network.definition)
        const marked = yield* markedEvent(definition, request, marker)
        yield* network.record(marked)

        return marked
      })

      const loggedNow = log.facts(start).pipe(
        Stream.filter(isFlow),
        Stream.map((fact) => decodeFlowOption(fact.data)),
        Stream.filter(Option.isSome),
        Stream.runFold(
          () => ({ waiting: Waiting.none, recent: Recent.none }),
          (before, flow) => ({
            waiting: Waiting.step(before.waiting, flow.value),
            recent: Recent.step(before.recent, flow.value)
          })
        ),
        Effect.orDie
      )

      const waitingNow = Effect.map(loggedNow, (logged) => logged.waiting)

      const recentMessages = Effect.map(loggedNow, (logged) =>
        Recent.withUnopened(logged.recent, Waiting.unopened(logged.waiting))
      ).pipe(Effect.withSpan("Graph.recentMessages"))

      const waitingAt = Effect.fn("Graph.waitingAt")(function* (node: NodeName) {
        const waiting = yield* waitingNow

        return Waiting.at(waiting, node)
      })

      const unopened = Effect.map(waitingNow, Waiting.unopened).pipe(Effect.withSpan("Graph.unopened"))

      const applyAll = (edits: Arr.NonEmptyReadonlyArray<Edit>, editor: Actor) =>
        network
          .apply(edits, editor)
          .pipe(Effect.mapError((error) => (Predicate.isTagged(error, "EditRefused") ? error : unsaved(edits))))

      const current = yield* SubscriptionRef.get(network.definition)
      const names = yield* Effect.forEach(Object.keys(current.nodes), nodeName)
      yield* Effect.forEach(names, network.wake)

      const sendFromWindow = Effect.fn("Graph.sendFromWindow")(function* <E = never, R = never>(
        window: NodeName,
        text: string,
        sender: Actor,
        eachEdge: EachEdge<E, R> = everyTime
      ) {
        const context = network.contextFor(window)
        const node = yield* context.node

        if (!Option.exists(node, isWindow)) return yield* new NotAWindow({ node: window })
        const outlets = yield* context.outlets

        if (!Arr.isReadonlyArrayNonEmpty(outlets)) return yield* new Unconnected({ window })

        return yield* Effect.forEach(outlets, (outlet) => eachEdge(outlet, outlet.send(text, sender)))
      })

      const sendFromWindowTo = Effect.fn("Graph.sendFromWindowTo")(function* (
        window: NodeName,
        to: NodeName,
        text: string,
        sender: Actor
      ) {
        const context = network.contextFor(window)
        const node = yield* context.node

        if (!Option.exists(node, isWindow)) return yield* new NotAWindow({ node: window })
        const outlets = yield* context.outlets

        const outlet = yield* Effect.fromOption(Arr.findFirst(outlets, (one) => one.to === to)).pipe(
          Effect.mapError(() => new Unconnected({ window }))
        )

        return yield* outlet.send(text, sender)
      })

      return Graph.of({
        definition: SubscriptionRef.get(network.definition),
        definitionChanges: SubscriptionRef.changes(network.definition),
        slices: Effect.map(SubscriptionRef.get(network.definition), (definition) =>
          slicesOf(definition, options.processes)
        ),
        mapping: SubscriptionRef.get(mapping),
        mappingChanges: SubscriptionRef.changes(mapping),
        setMapping,
        processes: Effect.succeed(options.processes),
        apply: (edit: Edit, editor: Actor) => applyAll([edit], editor),
        applyAll,
        flow: log.appended.pipe(
          Stream.filter(isFlow),
          Stream.mapEffect((fact) => decodeFlow(fact.data).pipe(Effect.orDie))
        ),
        waitingAt,
        unopened,
        recentMessages,
        sendFromWindow,
        sendFromWindowTo,
        taxonomy: Effect.map(SubscriptionRef.get(network.definition), taxonomyOf),
        record: (node, event) => network.contextFor(node).record(event),
        mark
      })
    })
  )

export const layer = (options: Options) =>
  live(options).pipe(
    Layer.provide(NodeEntity.layer),
    Layer.provideMerge(Network.layer(expand(options.graph, options.processes, options.owner), options.owner)),
    Layer.provideMerge(Leases.layer)
  )
