import type { Actor } from "@storm/kernel/Actor.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { Context } from "effect"
import type { Array, Effect, Stream } from "effect"
import type { Definition, Mapping, MappingUnsaved, Processes, Slice } from "./Definition.ts"
import type { Edit, EditRefused } from "./Edit.ts"
import type { Flow } from "./Flow.ts"
import type { Message, WindowRefused } from "./NodeKind.ts"
import type { WaitingAt } from "./Waiting.ts"

export class Graph extends Context.Service<
  Graph,
  {
    readonly definition: Effect.Effect<Definition>
    readonly definitionChanges: Stream.Stream<Definition>
    readonly slices: Effect.Effect<ReadonlyArray<Slice>>
    readonly mapping: Effect.Effect<Mapping>
    readonly mappingChanges: Stream.Stream<Mapping>
    readonly setMapping: (mapping: Mapping) => Effect.Effect<Mapping, MappingUnsaved>
    readonly processes: Effect.Effect<Processes>
    readonly apply: (edit: Edit, by: Actor) => Effect.Effect<Definition, EditRefused>
    readonly applyAll: (edits: Array.NonEmptyReadonlyArray<Edit>, by: Actor) => Effect.Effect<Definition, EditRefused>
    readonly flow: Stream.Stream<Flow>
    readonly waitingAt: (node: NodeName) => Effect.Effect<WaitingAt>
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
  }
>()("@storm/graph/Graph") {}
