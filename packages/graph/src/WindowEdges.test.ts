import { describe, expect, it } from "@effect/vitest"
import { Outage } from "@storm/primitives/FactLog.testing.ts"
import { Effect, Ref } from "effect"
import { onTestFinished } from "vitest"
import {
  firstAgent,
  keyNumbered,
  openStormWithTwoAgents,
  secondAgent,
  sendFromWindow,
  sentTo,
  settled
} from "./tear/StormUnderTest.ts"

const message = { text: "ship the sidebar", key: keyNumbered(1) }

const failedOnTheSecondEdgeThenRetried = Effect.gen(function* () {
  yield* Outage.use((down) => down.failNext(3, sentTo(secondAgent)))
  const first = yield* sendFromWindow(message)
  const retried = yield* sendFromWindow(message)
  yield* settled

  return [first, retried]
})

describe("a window message sent with a key to two agents", () => {
  it("reaches each agent once when it is retried after the second edge failed", async () => {
    const app = await openStormWithTwoAgents()
    onTestFinished(() => app.runtime.dispose())

    const outcomes = await app.runtime.runPromise(failedOnTheSecondEdgeThenRetried)
    const received = await app.runtime.runPromise(Ref.get(app.seen))

    expect(outcomes).toEqual(["FactUnrecorded", "sent"])
    expect(received.map((delivery) => delivery.to).toSorted()).toEqual([secondAgent, firstAgent].toSorted())
  })
})
