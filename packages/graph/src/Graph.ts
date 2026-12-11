import type { Actor } from "@storm/kernel/Actor.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"

import { Context } from "effect"
import type { Array, Effect, Stream } from "effect"
import type { Definition, EdgeKind, Mapping, MappingUnsaved, Processes, Slice } from "./Definition.ts"
import type { Edit, EditRefused } from "./Edit.ts"
import type { EventMarked, EventRecorded, Flow, MessageSent } from "./Flow.ts"
import type { EventRefused, KindEntry, MarkRefused, NewEvent } from "./Events.ts"
import type { MarkRequest } from "./Taxonomy.ts"
import type { Message, WindowRefused } from "./NodeKind.ts"
import type { WaitingAt } from "./Waiting.ts"
import type { FactUnrecorded } from "@storm/primitives/FactLog.ts"

export type WindowEdge = { readonly to: NodeName; readonly along: EdgeKind }

export type EachEdge<E, R> = (
  edge: WindowEdge,
  send: Effect.Effect<Message, WindowRefused>
) => Effect.Effect<Message, WindowRefused | E, R>

export const everyTime: EachEdge<never, never> = (_, send) => send

export class Graph extends Context.Service<
  Graph,
  {
    readonly definition: Effect.Effect<Definition>
    readonly definitionChanges: Stream.Stream<Definition>
    readonly slices: Effect.Effect<ReadonlyArray<Slice>>
    readonly mapping: Effect.Effect<Mapping>
    readonly mappingChanges: Stream.Stream<Mapping>
    readonly setMapping: (mapping: Mapping, by: Actor) => Effect.Effect<Mapping, MappingUnsaved>
    readonly processes: Effect.Effect<Processes>
    readonly apply: (edit: Edit, by: Actor) => Effect.Effect<Definition, EditRefused>
    readonly applyAll: (edits: Array.NonEmptyReadonlyArray<Edit>, by: Actor) => Effect.Effect<Definition, EditRefused>
    readonly flow: Stream.Stream<Flow>
    readonly waitingAt: (node: NodeName) => Effect.Effect<WaitingAt>
    readonly unopened: Effect.Effect<ReadonlyArray<MessageSent>>
    readonly recentMessages: Effect.Effect<ReadonlyArray<MessageSent>>
    readonly sendFromWindow: <E = never, R = never>(
      window: NodeName,
      text: string,
      sender: Actor,
      eachEdge?: EachEdge<E, R>
    ) => Effect.Effect<ReadonlyArray<Message>, WindowRefused | E, R>
    readonly sendFromWindowTo: (
      window: NodeName,
      to: NodeName,
      text: string,
      sender: Actor
    ) => Effect.Effect<Message, WindowRefused>
    readonly taxonomy: Effect.Effect<ReadonlyArray<KindEntry>>
    readonly record: (node: NodeName, event: NewEvent) => Effect.Effect<EventRecorded, EventRefused | FactUnrecorded>
    readonly mark: (request: MarkRequest, by: Actor) => Effect.Effect<EventMarked, MarkRefused | FactUnrecorded>
  }
>()("@storm/graph/Graph") {}
