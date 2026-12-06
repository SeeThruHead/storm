import { assert, layer } from "@effect/vitest"
import * as Action from "@storm/framework/Action.ts"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Option, Schema } from "effect"
import { Unidentified } from "@storm/framework/Identity.ts"
import { actions, groups } from "../contract.ts"
import * as Api from "./Api.ts"
import * as Fakes from "./Fakes.ts"

layer(serve(actions, Api.handlers.pipe(Layer.provide(Fakes.layer))))("the Storm API", (served) => {
  served.effect("refuses a call with no token on every context's actions, not only those that read the caller", () =>
    Effect.gen(function* () {
      const stranger = yield* client(actions, Option.none())

      const refused = yield* Effect.all([
        Effect.flip(stranger.ListInbox()),
        Effect.flip(stranger.ListRooms()),
        Effect.flip(stranger.ListBoards()),
        Effect.flip(stranger.ListTerminals({})),
        Effect.flip(stranger.ListFacts({ filter: {} }))
      ])

      assert.isTrue(refused.every(Schema.is(Unidentified)))
    })
  )

  served.effect("refuses a token no one holds on every context's actions, not only those that read the caller", () =>
    Effect.gen(function* () {
      const storm = yield* client(actions, Option.none())
      const stolen = { headers: { authorization: "Bearer stolen" } }

      const refused = yield* Effect.all([
        Effect.flip(storm.ListInbox(undefined, stolen)),
        Effect.flip(storm.ListRooms(undefined, stolen)),
        Effect.flip(storm.ListBoards(undefined, stolen)),
        Effect.flip(storm.ListTerminals({}, stolen)),
        Effect.flip(storm.ListFacts({ filter: {} }, stolen))
      ])

      assert.isTrue(refused.every(Schema.is(Unidentified)))
    })
  )

  served.effect("serves every context's actions from one endpoint", () =>
    Effect.gen(function* () {
      const storm = yield* client(actions)
      const slices = yield* storm.ListSlices()
      const rooms = yield* storm.ListRooms()
      const boards = yield* storm.ListBoards()
      const spaces = yield* storm.ListDocSpaces()
      const facts = yield* storm.ListFacts({ filter: { slice: NodeName.make("storm") } })
      const inbox = yield* storm.ListInbox()
      const agents = yield* storm.ListAgents()
      const terminals = yield* storm.ListTerminals({})

      assert.deepStrictEqual(
        [slices, rooms, boards, spaces].map((list) => list.length),
        [5, 5, 5, 5]
      )
      assert.isTrue(facts.length > 0)
      assert.isTrue(inbox.length > 0)
      assert.isTrue(agents.length > 0)
      assert.isTrue(terminals.length > 0)
    })
  )

  served.effect("keeps every action tag unique across contexts, so merging drops none", () =>
    Effect.sync(() => {
      const perContext = groups.map((group) => group.requests.size).reduce((total, size) => total + size, 0)

      assert.strictEqual(Action.catalogue(actions).length, perContext)
    })
  )
})
