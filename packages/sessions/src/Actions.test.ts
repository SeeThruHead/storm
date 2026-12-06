import { assert, layer } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { SessionsActions } from "./Actions.ts"
import * as Fake from "./Fake.ts"
import { handlers } from "./Handlers.ts"

const served = serve(
  SessionsActions,
  handlers.pipe(Layer.provide(Fake.layer), Layer.provide(SecureRandom.layerWebCrypto))
)

layer(served)("Sessions over HTTP", (it) => {
  it.effect("answers every action from the fake", () =>
    Effect.gen(function* () {
      const sessions = yield* client(SessionsActions)
      const agents = yield* sessions.ListAgents()
      const statuses = yield* Stream.runCollect(Stream.take(sessions.WatchStatuses(), agents.length))
      const past = yield* sessions.ListSessions({ agent: NodeName.make("storm-lead") })
      const session = past[0]?.id ?? (yield* Effect.die("no sessions"))
      const transcript = yield* Stream.runCollect(Stream.take(sessions.WatchTranscript({ session }), 2))

      assert.strictEqual(Array.from(statuses).length, agents.length)
      assert.strictEqual(past.length, 5)
      assert.strictEqual(Array.from(transcript)[0]?._tag, "UserTurn")
    })
  )
})
