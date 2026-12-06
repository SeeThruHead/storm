import { assert, describe, it } from "@effect/vitest"
import { Effect, Fiber, Ref } from "effect"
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
  yield* TestClock.adjust("10 seconds")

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

  it.effect("a mark that keeps failing is given up after a few sends and says so", () =>
    Effect.gen(function* () {
      const { sent, sending } = yield* sendingThatFails(100, { _tag: "RpcClientError" })
      const notice = yield* settled(markSaved(sending))

      assert.strictEqual(notice, markNotSaved)
      const sends = yield* Ref.get(sent)
      assert.strictEqual(sends, 4)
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
