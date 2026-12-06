import { assert, layer } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { NodeName, RoomId } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { CommsActions } from "./Actions.ts"
import * as Fake from "./Fake.ts"
import { handlers } from "./Handlers.ts"

const served = serve(CommsActions, handlers.pipe(Layer.provide(Fake.layer), Layer.provide(SecureRandom.layerWebCrypto)))

layer(served)("Comms over HTTP", (it) => {
  it.effect("answers every action from the fake", () =>
    Effect.gen(function* () {
      const comms = yield* client(CommsActions)
      const rooms = yield* comms.ListRooms()
      const room = rooms[0]?.id ?? (yield* Effect.die("no rooms"))
      const posts = yield* comms.ListPosts({ room })
      const sent = yield* comms.SendPost({ room, text: "storm-lead, is PR 212 merged?" })
      const watched = yield* Stream.runCollect(Stream.take(comms.WatchPosts({ room }), posts.length + 1))

      assert.strictEqual(rooms.length, 5)
      assert.strictEqual(posts.length, 10)
      assert.deepStrictEqual(sent.woke, [NodeName.make("storm-lead")])
      assert.strictEqual(Array.from(watched).at(-1)?.id, sent.id)
    })
  )

  it.effect("carries RoomNotFound across the wire", () =>
    Effect.gen(function* () {
      const comms = yield* client(CommsActions)
      const error = yield* Effect.flip(comms.ListPosts({ room: RoomId.make("01890000-0000-7000-8000-000000000000") }))

      assert.strictEqual(error._tag, "RoomNotFound")
    })
  )
})
