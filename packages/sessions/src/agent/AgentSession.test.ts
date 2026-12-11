import { TranscriptEntry } from "../Session.ts"
import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { Effect, FileSystem, Layer, Option, Ref, Schema, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import * as TerminalsFake from "../TerminalsFake.ts"
import { Human } from "./Human.ts"
import * as AgentSession from "./AgentSession.ts"
import { OutletName } from "./AgentTools.ts"
import { ClaudeCode, HarnessFailed } from "./ClaudeCode.ts"
import * as Recorded from "./Recorded.ts"

const sentAs = Schema.decodeSync(MessageId)("0190a000-0000-7000-8000-000000000001")

const worker = NodeName.make("storm-worker-3")
const lead = NodeName.make("storm-lead")
const recordedSession = "4f6c0f0e-6a59-4b9e-9d1e-2f3a1c7b8e01"

const fixture = new URL("./fixtures/worker-session.json", import.meta.url).pathname

const RecordingFile = Schema.fromJsonString(Schema.Array(Schema.Array(Schema.Unknown)))

const recording = FileSystem.FileSystem.use((fs) => fs.readFileString(fixture)).pipe(
  Effect.flatMap(Schema.decodeEffect(RecordingFile))
)

const services = Layer.mergeAll(
  AgentSession.memoryLedger,
  TerminalsFake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
  Human.unanswered,
  SecureRandom.layerWebCrypto,
  BunServices.layer
)

const letter = (id: string, text: string): AgentSession.Letter => ({
  id: AgentSession.LetterId.make(id),
  from: lead,
  text
})

const started = Effect.fn(function* (told: Ref.Ref<ReadonlyArray<string>>) {
  const tellLead = {
    name: OutletName.make("tell_lead"),
    description: "Send a message to storm-lead.",
    send: (text: string) =>
      Effect.as(
        Ref.update(told, (all) => [...all, text]),
        sentAs
      )
  }

  return yield* AgentSession.start({
    name: worker,
    brief: "You are storm-worker-3.",
    outlets: Effect.succeed([tellLead]),
    outletChanges: Stream.never,
    record: () => Effect.void
  })
})

const recorded = Effect.gen(function* () {
  const turns = yield* recording

  return yield* Recorded.make(turns)
})

const texts = (entries: ReadonlyArray<{ readonly _tag: string; readonly text?: string; readonly tool?: string }>) =>
  entries.map((entry) => entry.text ?? entry.tool)

describe("an agent node's Claude session", () => {
  it.live("taking a letter holds until its turn ends, and the reply leaves through the outlet the agent called", () =>
    Effect.gen(function* () {
      const claude = yield* recorded
      const told = yield* Ref.make<ReadonlyArray<string>>([])
      const agent = yield* started(told).pipe(Effect.provide(claude.layer))

      yield* agent.take(letter("m-1", "Is step 2 done?"))

      const sent = yield* Ref.get(told)
      const entries = yield* agent.transcript.pipe(Stream.take(4), Stream.runCollect)

      assert.deepStrictEqual(sent, ["sto-lknt step 2 is pushed and the tests pass."])
      assert.deepStrictEqual(texts(entries), [
        "storm-lead: Is step 2 done?",
        "The tests pass, so I'll tell the lead.",
        "tell_lead",
        "Told storm-lead."
      ])
    }).pipe(Effect.scoped, Effect.provide(services))
  )

  it.live("a message the agent sends through an outlet is in its transcript once, with the id it was sent as", () =>
    Effect.gen(function* () {
      const claude = yield* recorded
      const told = yield* Ref.make<ReadonlyArray<string>>([])
      const agent = yield* started(told).pipe(Effect.provide(claude.layer))

      yield* agent.take(letter("m-1", "Is step 2 done?"))

      const entries = yield* agent.transcript.pipe(Stream.take(4), Stream.runCollect)

      const tells = entries.flatMap((entry) =>
        TranscriptEntry.isAnyOf(["ToolCall"])(entry) ? [[entry.tool, entry.message]] : []
      )

      assert.deepStrictEqual(tells, [["tell_lead", sentAs]])
    }).pipe(Effect.scoped, Effect.provide(services))
  )

  it.live("after a restart the session resumes, and a letter delivered again is marked as such", () =>
    Effect.gen(function* () {
      const claude = yield* recorded
      const told = yield* Ref.make<ReadonlyArray<string>>([])

      const oneRun = Effect.gen(function* () {
        const agent = yield* started(told)

        yield* agent.take(letter("m-1", "Is step 2 done?"))

        return yield* agent.transcript.pipe(Stream.take(1), Stream.runCollect)
      }).pipe(Effect.scoped, Effect.provide(claude.layer))

      yield* oneRun
      const afterRestart = yield* oneRun
      const openings = yield* Ref.get(claude.openings)

      assert.deepStrictEqual(
        openings.map((opening) => Option.getOrUndefined(opening.resume)),
        [undefined, recordedSession]
      )
      assert.deepStrictEqual(texts(afterRestart), ["storm-lead (again): Is step 2 done?"])
    }).pipe(Effect.provide(services))
  )

  it.live("a subagent's own messages stay out of the agent's transcript", () =>
    Effect.gen(function* () {
      const claude = yield* recorded
      const told = yield* Ref.make<ReadonlyArray<string>>([])
      const agent = yield* started(told).pipe(Effect.provide(claude.layer))

      yield* agent.take(letter("m-1", "Is step 2 done?"))
      yield* agent.take(letter("m-2", "Still there?"))

      const entries = yield* agent.transcript.pipe(Stream.take(6), Stream.runCollect)

      assert.deepStrictEqual(texts(entries).slice(-2), [
        "storm-lead: Still there?",
        "Still here; picking up where we left off."
      ])
      assert.notInclude(texts(entries), "A subagent's working note.")
    }).pipe(Effect.scoped, Effect.provide(services))
  )

  it.live("a turn Claude reports as failed fails the take, so the mailbox delivers it again", () =>
    Effect.gen(function* () {
      const claude = yield* Recorded.make([
        [
          { type: "system", subtype: "init", session_id: recordedSession },
          { type: "result", subtype: "error_max_turns", is_error: true }
        ]
      ])

      const told = yield* Ref.make<ReadonlyArray<string>>([])
      const agent = yield* started(told).pipe(Effect.provide(claude.layer))
      const failed = yield* Effect.flip(agent.take(letter("m-1", "Is step 2 done?")))

      assert.strictEqual(failed._tag, "TurnFailed")
    }).pipe(Effect.scoped, Effect.provide(services))
  )

  it.live("a session that cannot start fails the take instead of leaving it waiting", () =>
    Effect.gen(function* () {
      const broken = Layer.succeed(
        ClaudeCode,
        ClaudeCode.of({ open: () => Stream.fail(new HarnessFailed({ message: "claude is not installed" })) })
      )

      const told = yield* Ref.make<ReadonlyArray<string>>([])
      const agent = yield* started(told).pipe(Effect.provide(broken))
      const failed = yield* Effect.flip(agent.take(letter("m-1", "Is step 2 done?")))

      assert.include(failed.message, "claude is not installed")
    }).pipe(Effect.scoped, Effect.provide(services))
  )
})
