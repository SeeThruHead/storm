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
      ApplyEdit: ({ edit }) => graph.apply(edit),
      ApplyEdits: ({ edits }) => graph.applyAll(edits),
      SetMapping: ({ mapping }) => graph.setMapping(mapping),
      WatchMapping: () => graph.mappingChanges,
      GetWaiting: ({ node }) => graph.waitingAt(node),
      WatchFlow: () => graph.flow,
      SendFromWindow: ({ window, text }) => graph.sendFromWindow(window, text)
    })
  })
)
