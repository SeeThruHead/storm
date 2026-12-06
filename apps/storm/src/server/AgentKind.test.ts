import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { Definition, Processes } from "@storm/graph/Definition.ts"
import type { Mapping } from "@storm/graph/Definition.ts"
import { Network } from "@storm/graph/Network.ts"
import { NodeKinds } from "@storm/graph/NodeKind.ts"
import type { Behaviour, Message } from "@storm/graph/NodeKind.ts"
import * as Runtime from "@storm/graph/Runtime.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import * as AgentSession from "@storm/sessions/agent/AgentSession.ts"
import type { ClaudeCode } from "@storm/sessions/agent/ClaudeCode.ts"
import * as Recorded from "@storm/sessions/agent/Recorded.ts"
import * as TerminalsFake from "@storm/sessions/TerminalsFake.ts"
import { Duration, Effect, FileSystem, Layer, Ref, Schedule, Schema } from "effect"
import { TestRunner } from "effect/cluster"
import { SecureRandom } from "effect/crypto"
import * as AgentKind from "./AgentKind.ts"

const node = (name: string) => NodeName.make(name)

const processes = Schema.decodeSync(Processes)({
  fallback: "pm-preset",
  known: { "pm-preset": { name: "pm-preset", display: "PM", roles: ["PM"], chat: "PM", board: [], who: "Who" } }
})

const mapping: Mapping = { name: "none", rules: [] }

const team = Schema.decodeSync(Definition)({
  nodes: {
    shane: { _tag: "Human", display: "Shane" },
    lead: { _tag: "Human", display: "Lead" },
    worker: { _tag: "Agent", role: "worker", brief: "You are the worker." },
    pm: { _tag: "Agent", role: "PM" }
  },
  edges: [
    { kind: "talks", from: "lead", to: "worker" },
    { kind: "reports", from: "pm", to: "lead" }
  ]
})

const fixture = new URL(import.meta.resolve("@storm/sessions/agent/fixtures/worker-session.json")).pathname

const RecordingFile = Schema.fromJsonString(Schema.Array(Schema.Array(Schema.Unknown)))

const recorded = FileSystem.FileSystem.use((fs) => fs.readFileString(fixture)).pipe(
  Effect.flatMap(Schema.decodeEffect(RecordingFile)),
  Effect.flatMap(Recorded.make),
  Effect.provide(BunServices.layer)
)

const recording = (seen: Ref.Ref<ReadonlyArray<Message>>): Behaviour => ({
  receive: (_, message) => Ref.update(seen, (messages) => [...messages, message])
})

const kinds = (seen: Ref.Ref<ReadonlyArray<Message>>, claude: Layer.Layer<ClaudeCode>) =>
  Layer.unwrap(Effect.map(AgentKind.make, (agent) => NodeKinds.layer({ Agent: agent, Human: recording(seen) }))).pipe(
    Layer.provide(
      Layer.mergeAll(
        claude,
        AgentSession.memoryLedger,
        TerminalsFake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
        SecureRandom.layerWebCrypto
      )
    )
  )

const storm = (behaviours: Layer.Layer<NodeKinds>) =>
  Runtime.layer({ graph: team, owner: node("shane"), mapping, processes }).pipe(
    Layer.provide(behaviours),
    Layer.provideMerge(TestRunner.layer),
    Layer.provideMerge(FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(":memory:")))),
    Layer.provide(SecureRandom.layerWebCrypto)
  )

const until = <A>(read: Effect.Effect<A>, done: (value: A) => boolean) =>
  read.pipe(
    Effect.repeat({ until: done, schedule: Schedule.spaced(Duration.millis(10)) }),
    Effect.timeout(Duration.seconds(5))
  )

const toolsOf = Effect.fnUntraced(function* (name: string) {
  const network = yield* Network
  const outlets = yield* network.contextFor(node(name)).outlets

  return outlets.map(AgentKind.agentOutlet).map((outlet) => outlet.name)
})

describe("the agent node kind", () => {
  it.live("a message sent along an edge reaches the agent's session, and its reply travels back along the edge", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      const claude = yield* recorded

      const sentAndAnswered = Effect.gen(function* () {
        const network = yield* Network
        const outlets = yield* network.contextFor(node("lead")).outlets
        const toWorker = yield* Effect.fromNullishOr(outlets.find((outlet) => outlet.to === node("worker")))

        yield* toWorker.send("Is step 2 done?")

        return yield* until(Ref.get(seen), (messages) => messages.length > 0)
      }).pipe(Effect.provide(storm(kinds(seen, claude.layer))))

      const answers = yield* sentAndAnswered

      assert.deepStrictEqual(
        answers.map((answer) => [answer.from, answer.to, answer.along, answer.text]),
        [["worker", "lead", "talks", "sto-lknt step 2 is pushed and the tests pass."]]
      )
    })
  )

  it.live("the agent's send tools are its edges and nothing else: no tool for a node it has no edge to", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      const claude = yield* recorded

      const [worker, pm] = yield* Effect.all([toolsOf("worker"), toolsOf("pm")]).pipe(
        Effect.provide(storm(kinds(seen, claude.layer)))
      )

      assert.deepStrictEqual(worker, ["tell_lead"])
      assert.deepStrictEqual(pm, ["report_to_lead"])
    })
  )
})
