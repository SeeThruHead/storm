import { CurrentActor } from "@storm/framework/Identity.ts"
import { Effect } from "effect"
import * as Once from "@storm/framework/Once.ts"
import { GraphActions, MarkEvent, SendFromWindow } from "./Actions.ts"
import { Graph } from "./Graph.ts"
import * as Structure from "./Structure.ts"
import { edgesOnce } from "./WindowEdges.ts"

export const handlers = GraphActions.toLayer(
  Effect.gen(function* () {
    const graph = yield* Graph
    const sentOnce = Once.keyed(SendFromWindow)
    const markedOnce = Once.keyed(MarkEvent)

    return GraphActions.of({
      GetGraph: () => graph.definition,
      GetGraphMermaid: () => Effect.map(graph.definition, Structure.mermaid),
      ListGraphProblems: () => Effect.map(graph.definition, Structure.problems),
      WatchGraph: () => graph.definitionChanges,
      ListSlices: () => graph.slices,
      GetMapping: () => graph.mapping,
      ListProcesses: () => graph.processes,
      ApplyEdit: ({ edit }) => Effect.flatMap(Effect.service(CurrentActor), (by) => graph.apply(edit, by)),
      ApplyEdits: ({ edits }) => Effect.flatMap(Effect.service(CurrentActor), (by) => graph.applyAll(edits, by)),
      SetMapping: ({ mapping }) => Effect.flatMap(Effect.service(CurrentActor), (by) => graph.setMapping(mapping, by)),
      WatchMapping: () => graph.mappingChanges,
      GetWaiting: ({ node }) => graph.waitingAt(node),
      ListUnopened: () => graph.unopened,
      ListRecentMessages: () => graph.recentMessages,
      WatchFlow: () => graph.flow,
      SendFromWindow: (request) =>
        sentOnce(
          request,
          Effect.flatMap(Effect.service(CurrentActor), (sender) =>
            graph.sendFromWindow(request.window, request.text, sender, edgesOnce(request.key))
          )
        ),
      GetTaxonomy: () => graph.taxonomy,
      MarkEvent: (request) =>
        markedOnce(
          request,
          Effect.flatMap(Effect.service(CurrentActor), (by) => graph.mark(request, by))
        )
    })
  })
)
