import { TranscriptEntry } from "../Session.ts"
import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { EntryId, NodeName } from "@storm/kernel/Ids.ts"
import { start } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { Effect, Fiber, FileSystem, Layer, Redacted, Ref, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { Asks, type AskEntry, Letters, SecretName, SecretStore, lateAnswer, lateSecret } from "./Asks.ts"
import * as AsksModule from "./Asks.ts"

const pm = NodeName.make("storm-pm")

const token = SecretName.make("gitea_token")

const secretValue = "test-secret-not-real"

const kept = Effect.gen(function* () {
  const secrets = yield* Ref.make<ReadonlyMap<string, string>>(new Map())
  const letters = yield* Ref.make<ReadonlyArray<string>>([])

  const store = Layer.succeed(
    SecretStore,
    SecretStore.of({
      path: (agent, name) => `/vault/${agent}/${name}`,
      put: (agent, name, value) =>
        Ref.update(secrets, (all) => new Map([...all, [`${agent}/${name}`, Redacted.value(value)]]))
    })
  )

  const sent = Layer.succeed(
    Letters,
    Letters.of({ send: (agent, text) => Ref.update(letters, (all) => [...all, `${agent}: ${text}`]) })
  )

  return { secrets, letters, ports: Layer.merge(store, sent) }
})

type Kept = Effect.Success<typeof kept>

const asksIn = (facts: string, held: Kept) =>
  AsksModule.layer.pipe(
    Layer.provideMerge(FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(facts)))),
    Layer.provideMerge(held.ports),
    Layer.provide(SecureRandom.layerWebCrypto)
  )

const scratch = FileSystem.FileSystem.use((fs) => fs.makeTempDirectoryScoped())

const firstAsk = (agent: NodeName) =>
  Effect.flatMap(Effect.service(Asks), (asks) =>
    asks.entries(agent).pipe(
      Stream.filter((entry) => TranscriptEntry.isAnyOf(["Question", "SecretAsked"])(entry)),
      Stream.runHead,
      Effect.flatMap(Effect.fromOption),
      Effect.orDie
    )
  )

const seen = (agent: NodeName, count: number) =>
  Effect.flatMap(Effect.service(Asks), (asks) => asks.entries(agent).pipe(Stream.take(count), Stream.runCollect))

const tags = (entries: ReadonlyArray<AskEntry>) => entries.map((entry) => entry._tag)

describe("Asks", () => {
  it.live("an agent's question waits for Shane's answer, takes it once and refuses a second", () =>
    Effect.gen(function* () {
      const held = yield* kept
      const facts = `${yield* scratch}/facts.db`

      yield* Effect.gen(function* () {
        const asks = yield* Asks
        const waiting = yield* Effect.forkChild(asks.ask(pm, "Rail or composer?", ["Rail", "Composer"]))
        const question = yield* firstAsk(pm)
        yield* asks.answer(pm, question.id, "Composer")
        const answered = yield* Fiber.join(waiting)
        const again = yield* Effect.flip(asks.answer(pm, question.id, "Rail"))
        const missing = yield* Effect.flip(asks.answer(pm, EntryId.make("019a0000-0000-7000-8000-000000000000"), "x"))
        const entries = yield* seen(pm, 2)

        assert.strictEqual(answered, "Composer")
        assert.strictEqual(again._tag, "AlreadySettled")
        assert.strictEqual(missing._tag, "NotAsked")
        assert.deepStrictEqual(tags(entries), ["Question", "Answered"])
        const letters = yield* Ref.get(held.letters)
        assert.deepStrictEqual(letters, [])
      }).pipe(Effect.provide(asksIn(facts, held)))
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )

  it.live("a stored secret goes to the store and the agent gets its path; no fact holds the value", () =>
    Effect.gen(function* () {
      const held = yield* kept
      const facts = `${yield* scratch}/facts.db`

      yield* Effect.gen(function* () {
        const asks = yield* Asks
        const log = yield* FactLog
        const waiting = yield* Effect.forkChild(asks.askSecret(pm, token, "to open pull requests"))
        const request = yield* firstAsk(pm)
        yield* asks.store(pm, request.id, Redacted.make(secretValue))
        const path = yield* Fiber.join(waiting)
        const all = yield* log.after(start, 1000)

        assert.strictEqual(path, "/vault/storm-pm/gitea_token")
        const secrets = yield* Ref.get(held.secrets)
        assert.deepStrictEqual([...secrets], [["storm-pm/gitea_token", secretValue]])
        assert.deepStrictEqual(
          all.map((fact) => fact.kind),
          ["agent.secret-asked", "agent.secret-stored"]
        )
        assert.isFalse(JSON.stringify(all).includes(secretValue))
      }).pipe(Effect.provide(asksIn(facts, held)))
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )

  it.live("after a restart an open ask is expired, and a late answer or secret reaches the agent as a letter", () =>
    Effect.gen(function* () {
      const held = yield* kept
      const facts = `${yield* scratch}/facts.db`

      const before = yield* Effect.gen(function* () {
        const asks = yield* Asks
        yield* Effect.forkChild(asks.ask(pm, "Ship it today?", []))
        yield* Effect.forkChild(asks.askSecret(pm, token, "to open pull requests"))

        return yield* seen(pm, 2)
      }).pipe(Effect.provide(asksIn(facts, held)), Effect.scoped)

      yield* Effect.gen(function* () {
        const asks = yield* Asks
        const [question, request] = before
        const expired = yield* seen(pm, 4)

        yield* asks.answer(pm, question?.id ?? EntryId.make("missing"), "Yes, today")
        yield* asks.store(pm, request?.id ?? EntryId.make("missing"), Redacted.make(secretValue))
        const after = yield* seen(pm, 6)

        assert.deepStrictEqual(tags(expired), ["Question", "SecretAsked", "AskExpired", "AskExpired"])
        assert.deepStrictEqual(tags(after).slice(4), ["Answered", "SecretStored"])
        const letters = yield* Ref.get(held.letters)
        assert.deepStrictEqual(letters, [
          `storm-pm: ${lateAnswer("Ship it today?", "Yes, today")}`,
          `storm-pm: ${lateSecret("gitea_token", "/vault/storm-pm/gitea_token")}`
        ])
      }).pipe(Effect.provide(asksIn(facts, held)))
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )
})
