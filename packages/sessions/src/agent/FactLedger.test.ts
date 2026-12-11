import { TranscriptEntry } from "../Session.ts"
import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { start } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { Effect, FileSystem, Layer, Option, Ref, Schema, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import * as TerminalsFake from "../TerminalsFake.ts"
import { Human } from "./Human.ts"
import { LetterId, SessionLedger } from "./AgentSession.ts"
import * as AgentSession from "./AgentSession.ts"
import { OutletName } from "./AgentTools.ts"
import { ClaudeSessionId } from "./ClaudeCode.ts"
import * as FactLedger from "./FactLedger.ts"
import * as Recorded from "./Recorded.ts"

const sentAs = Schema.decodeSync(MessageId)("0190a000-0000-7000-8000-000000000001")

const worker = NodeName.make("storm-worker-3")
const pm = NodeName.make("storm-pm")
const lead = NodeName.make("storm-lead")
const recordedSession = "4f6c0f0e-6a59-4b9e-9d1e-2f3a1c7b8e01"

const fixture = new URL("./fixtures/worker-session.json", import.meta.url).pathname

const RecordingFile = Schema.fromJsonString(Schema.Array(Schema.Array(Schema.Unknown)))

const recorded = FileSystem.FileSystem.use((fs) => fs.readFileString(fixture)).pipe(
  Effect.flatMap(Schema.decodeEffect(RecordingFile)),
  Effect.flatMap(Recorded.make)
)

const ledgerIn = (facts: string) =>
  FactLedger.layer.pipe(
    Layer.provideMerge(FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(facts)))),
    Layer.provide(SecureRandom.layerWebCrypto)
  )

const services = Layer.mergeAll(
  TerminalsFake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
  Human.unanswered,
  SecureRandom.layerWebCrypto
)

const tellLead = {
  name: OutletName.make("tell_lead"),
  description: "Send a message to storm-lead.",
  send: () => Effect.succeed(sentAs)
}

const oneRun = Effect.gen(function* () {
  const agent = yield* AgentSession.start({
    name: worker,
    brief: "You are storm-worker-3.",
    outlets: Effect.succeed([tellLead]),
    outletChanges: Stream.never,
    record: () => Effect.void
  })

  yield* agent.take({ id: LetterId.make("m-1"), from: lead, text: "Is step 2 done?" })

  return yield* agent.transcript.pipe(Stream.take(1), Stream.runCollect)
}).pipe(Effect.scoped)

const scratch = FileSystem.FileSystem.use((fs) => fs.makeTempDirectoryScoped())

describe("the session ledger in the fact log", () => {
  it.live("after a server restart the agent resumes its own Claude session and marks a letter delivered again", () =>
    Effect.gen(function* () {
      const facts = `${yield* scratch}/facts.db`
      const claude = yield* recorded
      const run = oneRun.pipe(Effect.provide([claude.layer, services, ledgerIn(facts)]))

      yield* run
      const afterRestart = yield* run
      const openings = yield* Ref.get(claude.openings)

      assert.deepStrictEqual(
        openings.map((opening) => Option.getOrUndefined(opening.resume)),
        [undefined, recordedSession]
      )
      assert.deepStrictEqual(
        afterRestart.map((entry) =>
          TranscriptEntry.isAnyOf(["UserTurn", "AgentTurn"])(entry) ? entry.text : entry._tag
        ),
        ["storm-lead (again): Is step 2 done?"]
      )
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )

  it.live("each agent keeps its own session and last letter, and the newest one wins", () =>
    Effect.gen(function* () {
      const facts = `${yield* scratch}/facts.db`
      const first = ClaudeSessionId.make("0e5d2a10-3c4b-4f7e-8a19-6b2c7d8e9f01")
      const second = ClaudeSessionId.make("7a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d")
      const other = ClaudeSessionId.make("9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f")

      yield* Effect.gen(function* () {
        const ledger = yield* SessionLedger
        yield* ledger.recordSession(worker, first)
        yield* ledger.recordSession(pm, other)
        yield* ledger.recordSession(worker, second)
        yield* ledger.recordLetter(worker, LetterId.make("m-1"))
        yield* ledger.recordLetter(worker, LetterId.make("m-2"))
      }).pipe(Effect.provide(ledgerIn(facts)))

      const read = Effect.gen(function* () {
        const ledger = yield* SessionLedger

        return {
          worker: yield* ledger.session(worker),
          pm: yield* ledger.session(pm),
          letter: yield* ledger.lastLetter(worker),
          pmLetter: yield* ledger.lastLetter(pm)
        }
      })

      const after = yield* read.pipe(Effect.provide(ledgerIn(facts)))

      assert.deepStrictEqual(after, {
        worker: Option.some(second),
        pm: Option.some(other),
        letter: Option.some(LetterId.make("m-2")),
        pmLetter: Option.none()
      })
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )

  it.live("recording the session it already has appends nothing", () =>
    Effect.gen(function* () {
      const facts = `${yield* scratch}/facts.db`
      const session = ClaudeSessionId.make(recordedSession)

      const count = yield* Effect.gen(function* () {
        const ledger = yield* SessionLedger
        yield* ledger.recordSession(worker, session)
        yield* ledger.recordSession(worker, session)
        const log = yield* FactLog

        return (yield* log.after(start, 100)).length
      }).pipe(Effect.provide(ledgerIn(facts)))

      assert.strictEqual(count, 1)
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )
})
