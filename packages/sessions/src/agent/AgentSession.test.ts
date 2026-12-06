import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, FileSystem, Layer, Option, Queue, Ref, Schema, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import * as TerminalsFake from "../TerminalsFake.ts"
import * as AgentSession from "./AgentSession.ts"
import { OutletName } from "./AgentTools.ts"
import * as Recorded from "./Recorded.ts"

const worker = NodeName.make("storm-worker-3")
const lead = NodeName.make("storm-lead")
const recordedSession = "4f6c0f0e-6a59-4b9e-9d1e-2f3a1c7b8e01"

const fixture = new URL("./fixtures/worker-session.json", import.meta.url).pathname

const RecordingFile = Schema.fromJsonString(Schema.Array(Schema.Array(Schema.Unknown)))

const recording = FileSystem.FileSystem.use((fs) => fs.readFileString(fixture)).pipe(
  Effect.flatMap(Schema.decodeEffect(RecordingFile))
)

const services = Layer.mergeAll(
  TerminalsFake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
  SecureRandom.layerWebCrypto,
  BunServices.layer
)

const withLedger = Layer.merge(AgentSession.memoryLedger, services)

const started = Effect.fn(function* (told: Ref.Ref<ReadonlyArray<string>>) {
  const mailbox = yield* Queue.unbounded<AgentSession.Letter>()
  const tellLead = {
    name: OutletName.make("tell_lead"),
    description: "Send a message to storm-lead.",
    send: (text: string) => Ref.update(told, (all) => [...all, text])
  }
  const session = yield* AgentSession.run({
    name: worker,
    brief: "You are storm-worker-3.",
    mailbox: Stream.fromQueue(mailbox),
    outlets: [tellLead]
  })

  return { mailbox, session }
})

describe("an agent node's Claude session", () => {
  it.live("a letter becomes a turn, and the reply leaves through the outlet the agent called", () =>
    Effect.gen(function* () {
      const turns = yield* recording
      const recorded = yield* Recorded.make(turns)
      const told = yield* Ref.make<ReadonlyArray<string>>([])
      const { mailbox, session } = yield* started(told).pipe(Effect.provide(recorded.layer))

      yield* Queue.offer(mailbox, { from: lead, text: "Is step 2 done?" })

      const entries = yield* session.transcript.pipe(Stream.take(4), Stream.runCollect)
      const sent = yield* Ref.get(told)

      assert.deepStrictEqual(
        entries.map((entry) => [entry._tag, entry._tag === "ToolCall" ? entry.tool : entry.text]),
        [
          ["UserTurn", "storm-lead: Is step 2 done?"],
          ["AgentTurn", "The tests pass, so I'll tell the lead."],
          ["ToolCall", "tell_lead"],
          ["AgentTurn", "Told storm-lead."]
        ]
      )
      assert.deepStrictEqual(sent, ["sto-lknt step 2 is pushed and the tests pass."])
    }).pipe(Effect.scoped, Effect.provide(withLedger))
  )

  it.live("after a restart the agent's session resumes instead of starting over", () =>
    Effect.gen(function* () {
      const turns = yield* recording
      const recorded = yield* Recorded.make(turns)
      const told = yield* Ref.make<ReadonlyArray<string>>([])

      const firstRun = Effect.gen(function* () {
        const { mailbox, session } = yield* started(told)

        yield* Queue.offer(mailbox, { from: lead, text: "Is step 2 done?" })
        yield* session.transcript.pipe(Stream.take(4), Stream.runDrain)
      }).pipe(Effect.scoped, Effect.provide(recorded.layer))

      yield* firstRun
      yield* firstRun

      const openings = yield* Ref.get(recorded.openings)

      assert.deepStrictEqual(
        openings.map((opening) => Option.getOrUndefined(opening.resume)),
        [undefined, recordedSession]
      )
    }).pipe(Effect.provide(withLedger))
  )

  it.live("a subagent's own messages stay out of the agent's transcript", () =>
    Effect.gen(function* () {
      const turns = yield* recording
      const recorded = yield* Recorded.make(turns)
      const told = yield* Ref.make<ReadonlyArray<string>>([])
      const { mailbox, session } = yield* started(told).pipe(Effect.provide(recorded.layer))

      yield* Queue.offerAll(mailbox, [
        { from: lead, text: "Is step 2 done?" },
        { from: lead, text: "Still there?" }
      ])

      const entries = yield* session.transcript.pipe(Stream.take(6), Stream.runCollect)
      const texts = entries.flatMap((entry) => (entry._tag === "ToolCall" ? [] : [entry.text]))

      assert.deepStrictEqual(texts.slice(-2), ["storm-lead: Still there?", "Still here; picking up where we left off."])
      assert.notInclude(texts, "A subagent's working note.")
    }).pipe(Effect.scoped, Effect.provide(withLedger))
  )
})
