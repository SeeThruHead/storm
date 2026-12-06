import { assert, layer } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { TimelineActions } from "./Actions.ts"
import * as Fake from "./Fake.ts"
import { handlers } from "./Handlers.ts"

const served = serve(
  TimelineActions,
  handlers.pipe(Layer.provide(Fake.layer), Layer.provide(SecureRandom.layerWebCrypto))
)

layer(served)("Timeline over HTTP", (it) => {
  it.effect("lists facts through a filter and watches the same facts oldest first", () =>
    Effect.gen(function* () {
      const timeline = yield* client(TimelineActions)
      const filter = { slice: NodeName.make("beacon") }
      const facts = yield* timeline.ListFacts({ filter })
      const watched = yield* Stream.runCollect(Stream.take(timeline.WatchFacts({ filter }), 3))

      assert.strictEqual(facts.length, 3)
      assert.isTrue(facts.every((fact) => fact.slice === "beacon"))
      assert.deepStrictEqual(Array.from(watched).toReversed(), facts)
    })
  )
})
