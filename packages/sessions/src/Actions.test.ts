import { TranscriptEntry } from "./Session.ts"
import { ActionKeys } from "@storm/framework/Once.ts"
import { assert, layer } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { ActionKey, NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Redacted, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { SessionsActions } from "./Actions.ts"
import * as Fake from "./Fake.ts"
import { handlers } from "./Handlers.ts"

const served = serve(
  SessionsActions,
  handlers.pipe(Layer.provide([Fake.layer, ActionKeys.memory]), Layer.provide(SecureRandom.layerWebCrypto))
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

  it.effect("an answer and a stored secret retried with their keys are each done once, and the retry succeeds", () =>
    Effect.gen(function* () {
      const sessions = yield* client(SessionsActions)
      const past = yield* sessions.ListSessions({ agent: NodeName.make("storm-pm") })
      const session = past[0]?.id ?? (yield* Effect.die("no sessions"))

      const seeded = yield* sessions.WatchTranscript({ session }).pipe(
        Stream.takeUntil((entry) => TranscriptEntry.isAnyOf(["SecretAsked"])(entry)),
        Stream.runCollect
      )

      const question =
        Array.from(seeded).find((entry) => TranscriptEntry.isAnyOf(["Question"])(entry))?.id ??
        (yield* Effect.die("no question"))

      const request =
        Array.from(seeded).find((entry) => TranscriptEntry.isAnyOf(["SecretAsked"])(entry))?.id ??
        (yield* Effect.die("no ask"))

      const answer = {
        session,
        question,
        answer: "The composer",
        key: ActionKey.make("019ad3a0-0000-7000-8000-0000000000c1")
      }

      const secret = {
        session,
        request,
        value: Redacted.make("token-value-77"),
        key: ActionKey.make("019ad3a0-0000-7000-8000-0000000000c2")
      }

      yield* Effect.all([sessions.AnswerQuestion(answer), sessions.AnswerQuestion(answer)])
      yield* Effect.all([sessions.StoreSecret(secret), sessions.StoreSecret(secret)])

      const after = yield* sessions.WatchTranscript({ session }).pipe(
        Stream.takeUntil((entry) => TranscriptEntry.isAnyOf(["SecretStored"])(entry)),
        Stream.runCollect
      )

      assert.deepStrictEqual(
        Array.from(after).flatMap((entry) =>
          TranscriptEntry.isAnyOf(["Answered", "SecretStored"])(entry) ? [entry._tag] : []
        ),
        ["Answered", "SecretStored"]
      )
    })
  )
})
