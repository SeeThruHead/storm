import type { Actor } from "@storm/kernel/Actor.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"

import { Context } from "effect"
import type { Array, Effect, Stream } from "effect"
import type { Definition, Mapping, MappingUnsaved, Processes, Slice } from "./Definition.ts"
import type { Edit, EditRefused } from "./Edit.ts"
import type { EventMarked, EventRecorded, Flow, MessageSent } from "./Flow.ts"
import type { EventRefused, KindEntry, MarkRefused, NewEvent } from "./Events.ts"
import type { MarkRequest } from "./Taxonomy.ts"
import type { Message, WindowRefused } from "./NodeKind.ts"
import type { WaitingAt } from "./Waiting.ts"
import type { FactUnrecorded } from "@storm/primitives/FactLog.ts"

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
    readonly unopened: Effect.Effect<ReadonlyArray<typeof MessageSent.Type>>
    readonly recentMessages: Effect.Effect<ReadonlyArray<typeof MessageSent.Type>>
    readonly sendFromWindow: (
      window: NodeName,
      text: string,
      sender: Actor
    ) => Effect.Effect<ReadonlyArray<Message>, WindowRefused>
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
