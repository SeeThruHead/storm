import { assert, layer } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { BoardId, SavedViewId, TicketKey } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { WorkActions } from "./Actions.ts"
import * as Fake from "./Fake.ts"
import { handlers } from "./Handlers.ts"

const served = serve(WorkActions, handlers.pipe(Layer.provide(Fake.layer), Layer.provide(SecureRandom.layerWebCrypto)))

const missing = "01890000-0000-7000-8000-000000000000"

layer(served)("Work over HTTP", (it) => {
  it.effect("answers every action from the fake", () =>
    Effect.gen(function* () {
      const work = yield* client(WorkActions)
      const boards = yield* work.ListBoards()
      const views = yield* work.ListSavedViews()
      const board = boards[0]?.id ?? (yield* Effect.die("no boards"))
      const unassigned = views.find((view) => view.name === "Unassigned")?.id ?? (yield* Effect.die("no view"))
      const all = yield* work.ListTickets({ board })
      const open = yield* work.ListTickets({ board, view: unassigned })
      const watched = yield* Stream.runCollect(Stream.take(work.WatchBoard({ board }), 1))
      const moved = yield* work.MoveTicket({ key: TicketKey.make("ST-138"), status: "doing" })
      const comment = yield* work.AddComment({ key: TicketKey.make("ST-138"), text: "Starting on this." })
      const detail = yield* work.GetTicket({ key: TicketKey.make("ST-138") })

      assert.strictEqual(boards.length, 5)
      assert.strictEqual(views.length, 6)
      assert.strictEqual(all.length, 14)
      assert.isTrue(open.every((ticket) => ticket.assignee === undefined))
      assert.strictEqual(watched.length, 1)
      assert.strictEqual(moved.status, "doing")
      assert.deepStrictEqual(detail.comments, [comment])
    })
  )

  it.effect("carries each typed error across the wire", () =>
    Effect.gen(function* () {
      const work = yield* client(WorkActions)
      const boards = yield* work.ListBoards()
      const board = boards[0]?.id ?? (yield* Effect.die("no boards"))
      const noBoard = yield* Effect.flip(work.ListTickets({ board: BoardId.make(missing) }))
      const noView = yield* Effect.flip(work.ListTickets({ board, view: SavedViewId.make(missing) }))
      const noTicket = yield* Effect.flip(work.GetTicket({ key: TicketKey.make("NOPE-1") }))

      assert.strictEqual(noBoard._tag, "BoardNotFound")
      assert.strictEqual(noView._tag, "ViewNotFound")
      assert.strictEqual(noTicket._tag, "TicketNotFound")
    })
  )
})
