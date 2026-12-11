import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { Definition, Processes } from "@storm/graph/Definition.ts"
import type { Mapping } from "@storm/graph/Definition.ts"
import { EventRecorded, isFlow } from "@storm/graph/Flow.ts"
import * as MailboxRepo from "@storm/graph/MailboxRepo.ts"
import { Network } from "@storm/graph/Network.ts"
import { NodeKinds } from "@storm/graph/NodeKind.ts"
import type { Behaviour, Message, NodeContext } from "@storm/graph/NodeKind.ts"
import { EventRefused } from "@storm/graph/Events.ts"
import * as Runtime from "@storm/graph/Runtime.ts"
import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { start } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import * as AgentSession from "@storm/sessions/agent/AgentSession.ts"
import type { ClaudeCode } from "@storm/sessions/agent/ClaudeCode.ts"
import * as Recorded from "@storm/sessions/agent/Recorded.ts"
import * as TerminalsFake from "@storm/sessions/TerminalsFake.ts"
import { Agent } from "@storm/sessions/agent/Agent.ts"
import { Human } from "@storm/sessions/agent/Human.ts"
import { DateTime, Duration, Effect, FileSystem, Layer, Option, Ref, Schedule, Schema, Stream } from "effect"
import type { DeliveryTries } from "@storm/graph/TriesRepo.ts"
import type { MessageStorage, Runners, Sharding } from "effect/cluster"
import { SecureRandom } from "effect/crypto"
import * as AgentKind from "./AgentKind.ts"
import * as AgentStates from "./AgentStates.ts"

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

const bareNeeds = (claude: Layer.Layer<ClaudeCode>) =>
  Agent.claudeCode.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        claude,
        AgentSession.memoryLedger,
        Human.unanswered,
        TerminalsFake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
        SecureRandom.layerWebCrypto
      )
    )
  )

const needs = (claude: Layer.Layer<ClaudeCode>) => Layer.mergeAll(bareNeeds(claude), AgentStates.layer)

const kinds = (seen: Ref.Ref<ReadonlyArray<Message>>, claude: Layer.Layer<ClaudeCode>) =>
  Layer.unwrap(Effect.map(AgentKind.make, (agent) => NodeKinds.layer({ Agent: agent, Human: recording(seen) }))).pipe(
    Layer.provide(needs(claude))
  )

const watchedKinds = (seen: Ref.Ref<ReadonlyArray<Message>>, claude: Layer.Layer<ClaudeCode>) =>
  Layer.unwrap(Effect.map(AgentKind.make, (agent) => NodeKinds.layer({ Agent: agent, Human: recording(seen) }))).pipe(
    Layer.provide(bareNeeds(claude))
  )

const heldKinds = (seen: Ref.Ref<ReadonlyArray<Message>>) =>
  NodeKinds.layer({ Agent: AgentKind.held, Human: recording(seen) })

const storm = <E, R = never>(
  behaviours: Layer.Layer<NodeKinds, never, R>,
  cluster: Layer.Layer<
    Sharding.Sharding | Runners.Runners | MessageStorage.MessageStorage | DeliveryTries,
    E,
    FactLog | SecureRandom.SecureRandom
  >,
  facts: string
) =>
  Runtime.layer({ graph: team, owner: node("shane"), mapping, processes }).pipe(
    Layer.provide(behaviours),
    Layer.provideMerge(cluster),
    Layer.provideMerge(FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(facts)))),
    Layer.provide(SecureRandom.layerWebCrypto)
  )

const inMemory = <R = never>(behaviours: Layer.Layer<NodeKinds, never, R>) =>
  storm(behaviours, MailboxRepo.memory, ":memory:")

const until = <A, R>(read: Effect.Effect<A, never, R>, done: (value: A) => boolean) =>
  read.pipe(
    Effect.repeat({ until: done, schedule: Schedule.spaced(Duration.millis(10)) }),
    Effect.timeout(Duration.seconds(5))
  )

const isSent = Schema.is(Schema.TaggedStruct("MessageSent", {}))

const sentCount = FactLog.use((log) => log.after(start, Number.MAX_SAFE_INTEGER)).pipe(
  Effect.orDie,
  Effect.map((facts) => facts.filter(isFlow).filter((fact) => isSent(fact.data)).length)
)

const isWorkerUp = Schema.is(Schema.TaggedStruct("NodeUp", { node: Schema.Literal("worker") }))

const workerUp = FactLog.use((log) => log.after(start, Number.MAX_SAFE_INTEGER)).pipe(
  Effect.orDie,
  Effect.map((facts) => facts.filter(isFlow).some((fact) => isWorkerUp(fact.data)))
)

const ackWindow = Duration.millis(300)

const sendToWorker = Effect.fnUntraced(function* (text: string) {
  const network = yield* Network
  const outlets = yield* network.contextFor(node("lead")).outlets
  const toWorker = yield* Effect.fromNullishOr(outlets.find((outlet) => outlet.to === node("worker")))

  return yield* toWorker.send(text)
})

const answering = (prompt: string) => [
  { type: "system", subtype: "init", session_id: "5a1e0c3d-7b2f-4e0a-9c61-0d4b8f2e7a90" },
  {
    type: "assistant",
    parent_tool_use_id: null,
    message: {
      content: [
        { type: "tool_use", name: "mcp__storm__tell_lead", input: { text: `answered: ${prompt.split("\n").at(-1)}` } }
      ]
    }
  },
  { type: "result", is_error: false }
]

const deciding = () => [
  { type: "system", subtype: "init", session_id: "5a1e0c3d-7b2f-4e0a-9c61-0d4b8f2e7a90" },
  {
    type: "assistant",
    parent_tool_use_id: null,
    message: {
      content: [
        {
          type: "tool_use",
          name: "mcp__storm__record_decision",
          input: { what: "Poll the holder socket", why: "It is cheap", alternatives: ["inotify"] }
        }
      ]
    }
  },
  { type: "result", is_error: false }
]

const recordedOf = Schema.decodeUnknownOption(Schema.toCodecJson(EventRecorded))

const decided = FactLog.use((log) => log.after(start, Number.MAX_SAFE_INTEGER)).pipe(
  Effect.orDie,
  Effect.map((facts) =>
    facts
      .filter(isFlow)
      .flatMap((fact) => Option.toArray(recordedOf(fact.data)))
      .map((event) => [event.node, event.kind, event.text, event.why, event.alternatives])
  )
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
      }).pipe(Effect.provide(inMemory(kinds(seen, claude.layer))))

      const answers = yield* sentAndAnswered

      assert.deepStrictEqual(
        answers.map((answer) => [answer.from, answer.to, answer.along, answer.text]),
        [["worker", "lead", "talks", "sto-lknt step 2 is pushed and the tests pass."]]
      )
    })
  )

  it.live("while the agent answers a letter its status reads working, and asleep again once it has answered", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      const claude = yield* recorded

      const lived = yield* Effect.gen(function* () {
        const states = yield* AgentStates.AgentStates
        const history = yield* Ref.make<ReadonlyArray<string>>([])
        yield* states.changes.pipe(
          Stream.runForEach((board) =>
            Option.match(Option.fromNullishOr(board[node("worker")]), {
              onNone: () => Effect.void,
              onSome: (now) => Ref.update(history, (all) => [...all, `${now.state}: ${now.note}`])
            })
          ),
          Effect.forkScoped
        )

        yield* sendToWorker("Is step 2 done?")
        yield* until(Ref.get(seen), (messages) => messages.length > 0)

        return yield* until(
          Ref.get(history),
          (all) =>
            all.includes("working: Reading a message from lead") && all.at(-1) === "asleep: Waiting for a message"
        )
      }).pipe(
        Effect.scoped,
        Effect.provide(inMemory(watchedKinds(seen, claude.layer)).pipe(Layer.provideMerge(AgentStates.layer)))
      )

      assert.deepStrictEqual(lived.filter((entry, index) => entry !== lived[index - 1]).slice(-3), [
        "asleep: Waiting for a message",
        "working: Reading a message from lead",
        "asleep: Waiting for a message"
      ])
    })
  )

  it.live("the agent's send tools are its edges and nothing else: no tool for a node it has no edge to", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      const claude = yield* recorded

      const [worker, pm] = yield* Effect.all([toolsOf("worker"), toolsOf("pm")]).pipe(
        Effect.provide(inMemory(kinds(seen, claude.layer)))
      )

      assert.deepStrictEqual(worker, ["tell_lead"])
      assert.deepStrictEqual(pm, ["report_to_lead"])
    })
  )

  it.live("before auth, an agent holds its letters unacked; once it starts they are all delivered, in order", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const facts = `${directory}/facts.db`
      const cluster = `${directory}/cluster.db`
      const whileHeld = yield* Ref.make<ReadonlyArray<Message>>([])
      const afterStart = yield* Ref.make<ReadonlyArray<Message>>([])
      const claude = yield* Recorded.reflecting(answering)

      yield* Effect.gen(function* () {
        yield* sendToWorker("first")
        yield* sendToWorker("second")
        yield* until(sentCount, (sent) => sent >= 2)
        yield* until(workerUp, (up) => up)
        yield* Effect.sleep(ackWindow)
      }).pipe(Effect.provide(storm(heldKinds(whileHeld), MailboxRepo.sqlite(cluster), facts)))

      const heard = yield* Ref.get(whileHeld)

      const answers = yield* until(Ref.get(afterStart), (messages) => messages.length >= 2).pipe(
        Effect.provide(storm(kinds(afterStart, claude.layer), MailboxRepo.sqlite(cluster), facts))
      )

      assert.deepStrictEqual(heard, [])
      assert.deepStrictEqual(
        answers.map((answer) => answer.text),
        ["answered: first", "answered: second"]
      )
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )

  it.live("one record_decision call from an agent lands in the fact log as that agent's decision", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      const claude = yield* Recorded.reflecting(deciding)

      const decisions = yield* Effect.gen(function* () {
        yield* sendToWorker("Should the holder poll?")

        return yield* until(decided, (found) => found.length > 0)
      }).pipe(Effect.provide(inMemory(kinds(seen, claude.layer))))

      assert.deepStrictEqual<ReadonlyArray<ReadonlyArray<unknown>>>(decisions, [
        ["worker", "decision", "Poll the holder socket", "It is cheap", ["inotify"]]
      ])
    })
  )
})

const saying = () => [
  { type: "system", subtype: "init", session_id: "5a1e0c3d-7b2f-4e0a-9c61-0d4b8f2e7a90" },
  { type: "assistant", parent_tool_use_id: null, message: { content: [{ type: "text", text: "Working on it." }] } },
  { type: "result", is_error: false }
]

const watched = (progress: Ref.Ref<number>): NodeContext => ({
  name: node("worker"),
  node: Effect.succeedNone,
  outlets: Effect.succeed([]),
  outletChanges: Stream.empty,
  progressed: Ref.update(progress, (count) => count + 1),
  record: (event) => Effect.fail(new EventRefused({ node: node("worker"), kind: event.kind, message: "not here" }))
})

const letterToWorker: Message = {
  id: MessageId.make("01937f6e-8c00-7000-8000-000000000002"),
  from: node("lead"),
  to: node("worker"),
  along: "talks",
  at: DateTime.makeUnsafe(0),
  text: "Take the next ticket"
}

describe("AgentKind progress", () => {
  it.live("what an agent writes to its transcript counts as progress, so its leases are renewed", () =>
    Effect.gen(function* () {
      const progress = yield* Ref.make(0)
      const claude = yield* Recorded.reflecting(saying)
      const context = watched(progress)

      const counts = yield* Effect.gen(function* () {
        const agent = yield* AgentKind.make
        yield* agent.up?.(context) ?? Effect.void
        const beforeTheTurn = yield* Ref.get(progress)
        yield* agent.receive(context, letterToWorker)
        const afterTheTurn = yield* until(Ref.get(progress), (count) => count > beforeTheTurn)

        return [beforeTheTurn, afterTheTurn]
      }).pipe(Effect.scoped, Effect.provide(needs(claude.layer)))

      assert.strictEqual(counts[0], 0)
      assert.isAbove(counts[1] ?? 0, 0)
    })
  )
})
