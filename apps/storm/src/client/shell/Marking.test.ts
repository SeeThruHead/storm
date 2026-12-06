import { assert, describe, it } from "@effect/vitest"
import * as GraphFake from "@storm/graph/Fake.ts"
import { MarkEvent } from "@storm/graph/Actions.ts"
import { decisionKind } from "@storm/graph/Events.ts"
import * as Once from "@storm/framework/Once.ts"
import { Graph } from "@storm/graph/Graph.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { MarkId, NodeName } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { Effect, Fiber, Ref, Stream } from "effect"
import { TestClock } from "effect/testing"
import { markNotSaved, markSaved } from "./Marking.ts"

type Failure = { readonly _tag: "RpcClientError" | "MarkRefused" }

const sendingThatFails = Effect.fnUntraced(function* (failures: number, failure: Failure) {
  const sent = yield* Ref.make(0)
  const sending = Effect.flatMap(
    Ref.updateAndGet(sent, (count) => count + 1),
    (count) => (count <= failures ? Effect.fail(failure) : Effect.void)
  )

  return { sent, sending }
})

const settled = Effect.fnUntraced(function* <A>(work: Effect.Effect<A>) {
  const running = yield* Effect.forkChild(work)
  yield* TestClock.adjust("5 minutes")

  return yield* Fiber.join(running)
})

describe("saving a mark", () => {
  it.effect("a mark whose first send is lost in transit is sent again and saved, with no notice", () =>
    Effect.gen(function* () {
      const { sent, sending } = yield* sendingThatFails(2, { _tag: "RpcClientError" })
      const notice = yield* settled(markSaved(sending))

      assert.strictEqual(notice, "")
      const sends = yield* Ref.get(sent)
      assert.strictEqual(sends, 3)
    })
  )

  it.effect("a mark that keeps failing is given up after nine sends and says so", () =>
    Effect.gen(function* () {
      const { sent, sending } = yield* sendingThatFails(100, { _tag: "RpcClientError" })
      const notice = yield* settled(markSaved(sending))

      assert.strictEqual(notice, markNotSaved)
      const sends = yield* Ref.get(sent)
      assert.strictEqual(sends, 9)
    })
  )

  it.effect("a mark the server refuses is not sent again, and says so", () =>
    Effect.gen(function* () {
      const { sent, sending } = yield* sendingThatFails(100, { _tag: "MarkRefused" })
      const notice = yield* settled(markSaved(sending))

      assert.strictEqual(notice, markNotSaved)
      const sends = yield* Ref.get(sent)
      assert.strictEqual(sends, 1)
    })
  )
})

describe("a mark whose answer is lost", () => {
  it.effect("is sent again with the same id and leaves one mark", () =>
    Effect.gen(function* () {
      const graph = yield* Graph
      const decided = yield* graph.record(NodeName.make("storm-pm"), { kind: decisionKind, text: "Ship on Friday" })
      const request = {
        event: decided.id,
        kind: decisionKind,
        mark: Mark.make("terrible"),
        id: MarkId.make("019ad3a0-0000-7000-8000-0000000000b1")
      }
      const answers = yield* Ref.make(0)
      const lostOnce = Effect.flatMap(
        Ref.updateAndGet(answers, (count) => count + 1),
        (count) => (count === 1 ? Effect.fail({ _tag: "RpcClientError" as const }) : Effect.void)
      )
      const watching = yield* graph.flow.pipe(
        Stream.filter((flow) => flow._tag === "EventMarked"),
        Stream.interruptWhen(Effect.sleep("4 minutes")),
        Stream.runCollect,
        Effect.forkScoped
      )
      yield* Effect.yieldNow
      const keys = yield* Once.ActionKeys
      const marked = Once.keyed(MarkEvent)(request.id, graph.mark(request, owner)).pipe(
        Effect.provideService(Once.ActionKeys, keys)
      )
      const notice = yield* settled(markSaved(Effect.andThen(marked, lostOnce)))
      const marks = yield* Fiber.join(watching)

      assert.strictEqual(notice, "")
      assert.strictEqual(Array.from(marks).length, 1)
    }).pipe(Effect.scoped, Effect.provide([GraphFake.layer, Once.ActionKeys.memory]))
  )
})
