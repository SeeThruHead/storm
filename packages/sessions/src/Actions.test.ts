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
  it.effect("answers every action from the fake, terminal bytes included", () =>
    Effect.gen(function* () {
      const sessions = yield* client(SessionsActions)
      const agents = yield* sessions.ListAgents()
      const statuses = yield* Stream.runCollect(Stream.take(sessions.WatchStatuses(), agents.length))
      const past = yield* sessions.ListSessions({ agent: NodeName.make("storm-lead") })
      const session = past[0]?.id ?? (yield* Effect.die("no sessions"))
      const transcript = yield* Stream.runCollect(Stream.take(sessions.WatchTranscript({ session }), 2))
      yield* sessions.SendInput({ session, bytes: new TextEncoder().encode("ls\r") })
      yield* sessions.ResizeTerminal({ session, size: { cols: 80, rows: 24 } })
      const screen = yield* Stream.runCollect(
        Stream.take(sessions.AttachTerminal({ session, size: { cols: 100, rows: 30 } }), 4)
      )

      assert.strictEqual(Array.from(statuses).length, agents.length)
      assert.strictEqual(past.length, 5)
      assert.strictEqual(Array.from(transcript)[0]?._tag, "UserTurn")
      assert.strictEqual(
        Array.from(screen, (bytes) => new TextDecoder().decode(bytes)).join(""),
        "storm-lead@sthdev $ ls\r\r\n[resized to 80x24]\r\n\r\n[resized to 100x30]\r\n"
      )
    })
  )
})
