import { assert, describe, it } from "@effect/vitest"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { EntryId, NodeName, SessionId } from "@storm/kernel/Ids.ts"
import { Duration, Effect, Fiber, Layer, Redacted, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { TestClock } from "effect/testing"
import * as Fake from "./Fake.ts"
import { TranscriptEntry, isRunning } from "./Session.ts"
import type { Status } from "./Session.ts"
import { Sessions } from "./Sessions.ts"

const fake = Fake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto))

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

  it.effect("refuses a session it does not have", () =>
    Effect.gen(function* () {
      const sessions = yield* Sessions
      const nobody = SessionId.make("01890000-0000-7000-8000-000000000000")
      const watched = yield* Effect.flip(Stream.runCollect(sessions.transcript(nobody)))

      assert.strictEqual(watched._tag, "SessionNotFound")
    }).pipe(Effect.provide(fake))
  )

  it.effect("answers storm-pm's question once, and refuses a second answer or an unknown question", () =>
    Effect.gen(function* () {
      const sessions = yield* Sessions
      const session = yield* currentSession("storm-pm")

      const seeded = yield* sessions.transcript(session).pipe(
        Stream.takeUntil((entry) => TranscriptEntry.isAnyOf(["SecretAsked"])(entry)),
        Stream.runCollect
      )

      const question =
        Array.from(seeded).find((entry) => TranscriptEntry.isAnyOf(["Question"])(entry))?.id ??
        (yield* Effect.die("no question"))

      yield* sessions.answer(session, question, "The composer", owner)
      const again = yield* Effect.flip(sessions.answer(session, question, "The message rail", owner))
      const unknown = yield* Effect.flip(sessions.answer(session, EntryId.make(session), "Either", owner))

      const answered = yield* sessions.transcript(session).pipe(
        Stream.takeUntil((entry) => TranscriptEntry.isAnyOf(["Answered"])(entry)),
        Stream.runCollect
      )

      assert.strictEqual(again._tag, "AlreadyAnswered")
      assert.strictEqual(unknown._tag, "NoSuchQuestion")
      assert.deepStrictEqual(
        Array.from(answered).flatMap((entry) => (TranscriptEntry.isAnyOf(["Answered"])(entry) ? [entry.answer] : [])),
        ["The composer"]
      )
    }).pipe(Effect.provide(fake))
  )

  it.effect("records a stored secret without its value, once", () =>
    Effect.gen(function* () {
      const sessions = yield* Sessions
      const session = yield* currentSession("storm-pm")

      const seeded = yield* sessions.transcript(session).pipe(
        Stream.takeUntil((entry) => TranscriptEntry.isAnyOf(["SecretAsked"])(entry)),
        Stream.runCollect
      )

      const request =
        Array.from(seeded).find((entry) => TranscriptEntry.isAnyOf(["SecretAsked"])(entry))?.id ??
        (yield* Effect.die("no ask"))

      yield* sessions.storeSecret(session, request, Redacted.make("token-value-77"), owner)
      const again = yield* Effect.flip(sessions.storeSecret(session, request, Redacted.make("token-value-77"), owner))

      const stored = yield* sessions.transcript(session).pipe(
        Stream.takeUntil((entry) => TranscriptEntry.isAnyOf(["SecretStored"])(entry)),
        Stream.runCollect
      )

      assert.strictEqual(again._tag, "AlreadyAnswered")
      assert.isTrue(
        Array.from(stored).some(
          (entry) => TranscriptEntry.isAnyOf(["SecretStored"])(entry) && entry.request === request
        )
      )
      assert.notInclude(JSON.stringify(Array.from(stored)), "token-value-77")
    }).pipe(Effect.provide(fake))
  )
})
