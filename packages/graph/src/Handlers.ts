import { CurrentActor } from "@storm/framework/Identity.ts"
import { Effect } from "effect"
import { GraphActions } from "./Actions.ts"
import { Graph } from "./Graph.ts"

export const handlers = GraphActions.toLayer(
  Effect.gen(function* () {
    const graph = yield* Graph

    return GraphActions.of({
      GetGraph: () => graph.definition,
      WatchGraph: () => graph.definitionChanges,
      ListSlices: () => graph.slices,
      GetMapping: () => graph.mapping,
      ListProcesses: () => graph.processes,
      ApplyEdit: ({ edit }) => Effect.flatMap(Effect.service(CurrentActor), (by) => graph.apply(edit, by)),
      ApplyEdits: ({ edits }) => Effect.flatMap(Effect.service(CurrentActor), (by) => graph.applyAll(edits, by)),
      SetMapping: ({ mapping }) => Effect.flatMap(Effect.service(CurrentActor), (by) => graph.setMapping(mapping, by)),
      WatchMapping: () => graph.mappingChanges,
      GetWaiting: ({ node }) => graph.waitingAt(node),
      WatchFlow: () => graph.flow,
      SendFromWindow: ({ window, text }) =>
        Effect.flatMap(Effect.service(CurrentActor), (sender) => graph.sendFromWindow(window, text, sender)),
      GetTaxonomy: () => graph.taxonomy,
      MarkEvent: (request) => Effect.flatMap(Effect.service(CurrentActor), (by) => graph.mark(request, by))
    })
  })
)
