import { Flow } from "@storm/graph/Flow.ts"
import { Graph } from "@storm/graph/Graph.ts"
import { Asks } from "@storm/sessions/agent/Asks.ts"
import { Effect, Layer, Predicate, Stream } from "effect"

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const graph = yield* Graph
    const asks = yield* Asks

    yield* graph.flow.pipe(
      Stream.runForEach((flow) => {
        if (!Flow.isAnyOf(["MessageSent"])(flow)) return Effect.void

        if (!Predicate.isTagged(flow.sender, "Person") || flow.id === undefined) return Effect.void

        return asks.answerWithLetter(flow.to, flow.id, flow.text).pipe(Effect.asVoid)
      }),
      Effect.withSpan("LetterAnswers.watch"),
      Effect.forkScoped({ startImmediately: true })
    )
  })
)
