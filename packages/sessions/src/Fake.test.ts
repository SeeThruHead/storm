import { assert, describe, it } from "@effect/vitest"
import { NodeName, SessionId } from "@storm/kernel/Ids.ts"
import { Duration, Effect, Fiber, Layer, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { TestClock } from "effect/testing"
import * as Fake from "./Fake.ts"
import { isRunning } from "./Session.ts"
import type { Status } from "./Session.ts"
import { Sessions } from "./Sessions.ts"

const fake = Fake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto))

const decoder = new TextDecoder()

const stateOf = (statuses: ReadonlyArray<Status>, agent: string) =>
  statuses.find((status) => status.agent === agent)?.state

const currentSession = Effect.fnUntraced(function* (agent: string) {
  const sessions = yield* Sessions
  const list = yield* sessions.sessions(NodeName.make(agent))

  return list[0]?.id ?? (yield* Effect.die(`${agent} has no sessions`))
})

describe("the Sessions fake", () => {
  it.effect("lists the agents already running, each linked to its current session", () =>
    Effect.gen(function* () {
      const agents = yield* Sessions.use((sessions) => sessions.agents)
      const lead = agents.find((status) => status.agent === "storm-lead")
      const leadSession = yield* currentSession("storm-lead")

      assert.strictEqual(agents.length, 14)
      assert.strictEqual(stateOf(agents, "media-pm"), "asleep")
      assert.strictEqual(agents.filter(isRunning).length, 12)
      assert.strictEqual(lead?.note, "Reviewing PR 212, the event log")
      assert.strictEqual(lead?.session, leadSession)
    }).pipe(Effect.provide(fake))
  )

  it.effect("starts agents and changes states as the clock moves, and tells watchers", () =>
    Effect.gen(function* () {
      const sessions = yield* Sessions
      const watching = yield* sessions.statuses.pipe(Stream.take(14 + 2), Stream.runCollect, Effect.forkChild)

      yield* TestClock.adjust(Duration.seconds(11))
      const collected = yield* Fiber.join(watching)
      const seen = Array.from(collected).slice(14)
      const agents = yield* sessions.agents

      assert.deepStrictEqual(
        seen.map((status) => [status.agent, status.state]),
        [
          ["storm-worker-3", "starting"],
          ["storm-worker-3", "working"]
        ]
      )
      assert.strictEqual(agents.length, 15)
    }).pipe(Effect.provide(fake))
  )

  it.effect("lists an agent's past sessions newest first", () =>
    Effect.gen(function* () {
      const sessions = yield* Sessions
      const pm = yield* sessions.sessions(NodeName.make("storm-pm"))
      const missing = yield* Effect.flip(sessions.sessions(NodeName.make("nobody")))

      assert.deepStrictEqual(
        pm.map((session) => session.title),
        [
          "Slice sidebar brief",
          "Primitives plan",
          "What to copy from Orca's chat",
          "Team roster for Storm",
          "Naming the slices"
        ]
      )
      assert.strictEqual(missing._tag, "AgentNotFound")
    }).pipe(Effect.provide(fake))
  )

  it.effect("streams a transcript, then the tool call the worker makes on the clock", () =>
    Effect.gen(function* () {
      const sessions = yield* Sessions
      const session = yield* currentSession("storm-worker-3")
      const watching = yield* sessions.transcript(session).pipe(Stream.take(3), Stream.runCollect, Effect.forkChild)

      yield* TestClock.adjust(Duration.seconds(12))
      const collected = yield* Fiber.join(watching)
      const seen = Array.from(collected)

      assert.deepStrictEqual(
        seen.map((entry) => entry._tag),
        ["UserTurn", "AgentTurn", "ToolCall"]
      )
    }).pipe(Effect.provide(fake))
  )

  it.effect("attaches at a size, echoes input and shows what the terminal writes", () =>
    Effect.gen(function* () {
      const sessions = yield* Sessions
      const session = yield* currentSession("storm-worker-3")
      const watching = yield* sessions
        .attach(session, { cols: 120, rows: 40 })
        .pipe(Stream.take(4), Stream.runCollect, Effect.forkChild)

      yield* Effect.yieldNow
      yield* sessions.input(session, new TextEncoder().encode("ls\r"))
      yield* TestClock.adjust(Fake.devServerUp)
      const chunks = yield* Fiber.join(watching)
      const screen = Array.from(chunks, (bytes) => decoder.decode(bytes)).join("")

      assert.strictEqual(
        screen,
        "storm-worker-3@sthdev $ \r\n[resized to 120x40]\r\nls\rbun run --cwd apps/storm dev\r\n  VITE ready on :5173\r\n"
      )
    }).pipe(Effect.provide(fake))
  )

  it.effect("refuses a session it does not have", () =>
    Effect.gen(function* () {
      const sessions = yield* Sessions
      const nobody = SessionId.make("01890000-0000-7000-8000-000000000000")
      const typed = yield* Effect.flip(sessions.input(nobody, new Uint8Array([1])))
      const watched = yield* Effect.flip(Stream.runCollect(sessions.transcript(nobody)))

      assert.strictEqual(typed._tag, "SessionNotFound")
      assert.strictEqual(watched._tag, "SessionNotFound")
    }).pipe(Effect.provide(fake))
  )
})
