import { assert, describe, it } from "@effect/vitest"
import { TicketKey } from "@storm/kernel/Ids.ts"
import { Duration, Effect, Fiber, Layer, Option, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { TestClock } from "effect/testing"
import * as Fake from "./Fake.ts"
import { Work } from "./Work.ts"

const fake = Fake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto))

const boardFor = (slice: string) =>
  Effect.flatMap(
    Work.use((work) => work.boards),
    (boards) => Effect.fromNullishOr(boards.find((board) => board.slice === slice))
  )

const viewNamed = (name: string) =>
  Effect.flatMap(
    Work.use((work) => work.savedViews),
    (views) => Effect.fromNullishOr(views.find((view) => view.name === name))
  )

const keysThrough = Effect.fnUntraced(function* (slice: string, view: string) {
  const board = yield* boardFor(slice)
  const saved = yield* viewNamed(view)
  const tickets = yield* Work.use((work) => work.tickets(board.id, Option.some(saved.id)))

  return tickets.map((ticket) => ticket.key)
})

const key = TicketKey.make

const statusOf = (wanted: TicketKey) => (tickets: ReadonlyArray<{ key: TicketKey; status: string }>) =>
  tickets.find((ticket) => ticket.key === wanted)?.status

describe("the Work fake", () => {
  it.effect("lists every board with the store it syncs with and that sync's state", () =>
    Effect.gen(function* () {
      const boards = yield* Work.use((work) => work.boards)

      assert.deepStrictEqual(
        boards.map((board) => [board.slice, board.store, board.sync.state]),
        [
          ["storm", "storm", "local"],
          ["homelab", "tk", "pending"],
          ["media", "linear", "ok"],
          ["atlas", "jira", "ok"],
          ["beacon", "jira", "pending"]
        ]
      )
    }).pipe(Effect.provide(fake))
  )

  it.effect("answers the saved views the way mockup-4's board shows them", () =>
    Effect.gen(function* () {
      const blocked = yield* keysThrough("storm", "Blocked")
      const ready = yield* keysThrough("storm", "Ready")
      const bugs = yield* keysThrough("storm", "Bugs")

      assert.deepStrictEqual(blocked, [key("ST-137"), key("ST-138"), key("ST-145")])
      assert.deepStrictEqual(ready, [key("ST-136"), key("ST-146"), key("ST-144"), key("ST-143")])
      assert.deepStrictEqual(bugs, [key("ST-134")])
    }).pipe(Effect.provide(fake))
  )

  it.effect("gives a ticket with its description and its threaded comments", () =>
    Effect.gen(function* () {
      const detail = yield* Work.use((work) => work.ticket(key("ST-131")))
      const [first, reply] = detail.comments

      assert.include(detail.description, "append-only SQL table")
      assert.strictEqual(detail.comments.length, 4)
      assert.strictEqual(reply?.replyTo, first?.id)
    }).pipe(Effect.provide(fake))
  )

  it.effect("moves tickets on the clock, and watchers of the board see each move", () =>
    Effect.gen(function* () {
      const work = yield* Work
      const board = yield* boardFor("storm")
      const watching = yield* work.boardLive(board.id).pipe(Stream.take(3), Stream.runCollect, Effect.forkChild)

      yield* TestClock.adjust(Duration.seconds(45))
      const seen = yield* Fiber.join(watching)

      assert.deepStrictEqual(seen.map(statusOf(key("ST-134"))), ["review", "done", "done"])
      assert.deepStrictEqual(seen.map(statusOf(key("ST-136"))), ["todo", "todo", "doing"])
    }).pipe(Effect.provide(fake))
  )

  it.effect("moves and comments as the viewer, and the ticket shows both", () =>
    Effect.gen(function* () {
      const work = yield* Work
      const moved = yield* work.move(key("HL-43"), "doing")
      const comment = yield* work.comment(key("HL-43"), "Keep the last seven.", Option.none())
      const detail = yield* work.ticket(key("HL-43"))

      assert.strictEqual(moved.status, "doing")
      assert.strictEqual(detail.ticket.status, "doing")
      assert.deepStrictEqual(comment.author, { _tag: "Node", node: Fake.viewer })
      assert.deepStrictEqual(detail.comments, [comment])
    }).pipe(Effect.provide(fake))
  )

  it.effect("refuses a ticket key it does not know", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(Work.use((work) => work.move(key("NOPE-1"), "done")))

      assert.strictEqual(error._tag, "TicketNotFound")
      assert.strictEqual(error.key, key("NOPE-1"))
    }).pipe(Effect.provide(fake))
  )
})
