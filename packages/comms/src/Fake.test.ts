import { assert, describe, it } from "@effect/vitest"
import { NodeName, RoomId } from "@storm/kernel/Ids.ts"
import { Effect, Fiber, Layer, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { TestClock } from "effect/testing"
import { Comms } from "./Comms.ts"
import * as Fake from "./Fake.ts"

const fake = Fake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto))

const roomFor = (slice: string) =>
  Effect.flatMap(
    Comms.use((comms) => comms.rooms),
    (rooms) => Effect.fromNullishOr(rooms.find((room) => room.slice === slice))
  )

const authorOf = (post: { readonly author: { readonly _tag: string } }) => post.author._tag

describe("the Comms fake", () => {
  it.effect("lists mockup-4's rooms with their Slack bridges", () =>
    Effect.gen(function* () {
      const rooms = yield* Comms.use((comms) => comms.rooms)

      assert.deepStrictEqual(
        rooms.map((room) => [room.slice, room.bridge?.state ?? "none"]),
        [
          ["storm", "connected"],
          ["homelab", "none"],
          ["media", "none"],
          ["atlas", "reconnecting"],
          ["beacon", "connected"]
        ]
      )
    }).pipe(Effect.provide(fake))
  )

  it.effect("keeps who each post woke, held and queued, and marks where the viewer stopped reading", () =>
    Effect.gen(function* () {
      const comms = yield* Comms
      const storm = yield* roomFor("storm")
      const posts = yield* comms.posts(storm.id)
      const plan = posts[2]

      assert.strictEqual(posts.length, 10)
      assert.deepStrictEqual(plan?.woke, [NodeName.make("storm-lead"), NodeName.make("storm-worker-2")])
      assert.deepStrictEqual(
        plan?.held.map((hold) => hold.node),
        [NodeName.make("storm-worker-3")]
      )
      assert.strictEqual(storm.unreadFrom, posts[7]?.id)
      assert.deepStrictEqual(posts.map(authorOf).filter((tag) => tag === "Person").length, 2)
    }).pipe(Effect.provide(fake))
  )

  it.effect("streams the room so far, then the reply that arrives on the clock, waking who it names", () =>
    Effect.gen(function* () {
      const comms = yield* Comms
      const storm = yield* roomFor("storm")
      const watching = yield* comms.postsLive(storm.id).pipe(Stream.take(11), Stream.runCollect, Effect.forkChild)

      yield* TestClock.adjust(Fake.replyArrives)
      const seen = yield* Fiber.join(watching)

      assert.strictEqual(seen.length, 11)
      assert.deepStrictEqual(seen.at(-1)?.woke, [NodeName.make("storm-pm")])
    }).pipe(Effect.provide(fake))
  )

  it.effect("posts as the viewer and wakes the members the text names", () =>
    Effect.gen(function* () {
      const comms = yield* Comms
      const beacon = yield* roomFor("beacon")
      const post = yield* comms.send(beacon.id, "beacon-lead and beacon-worker, ship it once staging is green.")
      const posts = yield* comms.posts(beacon.id)

      assert.deepStrictEqual(post.author, { _tag: "Node", node: Fake.viewer })
      assert.deepStrictEqual(post.woke, [NodeName.make("beacon-lead"), NodeName.make("beacon-worker")])
      assert.strictEqual(posts.at(-1)?.id, post.id)
    }).pipe(Effect.provide(fake))
  )

  it.effect("refuses a room that does not exist", () =>
    Effect.gen(function* () {
      const comms = yield* Comms
      const missing = RoomId.make("01890000-0000-7000-8000-000000000000")
      const error = yield* Effect.flip(comms.send(missing, "hello"))

      assert.strictEqual(error._tag, "RoomNotFound")
      assert.strictEqual(error.room, missing)
    }).pipe(Effect.provide(fake))
  )
})
