import { assert, describe, it } from "@effect/vitest"
import * as GraphFake from "@storm/graph/Fake.ts"
import { Flow, flowKind } from "@storm/graph/Flow.ts"
import { Graph } from "@storm/graph/Graph.ts"
import { editKind } from "@storm/graph/Network.ts"
import { decisionKind } from "@storm/graph/Events.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { FactId, MessageId, NodeName, generateId } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { FactKind } from "@storm/primitives/Fact.ts"
import type { NewFact } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { sessionStarted } from "@storm/sessions/agent/FactLedger.ts"
import { Timeline } from "@storm/timeline/Timeline.ts"
import { DateTime, Effect, Fiber, Layer, Schema, Stream } from "effect"
import type { Json } from "effect/Schema"
import { SecureRandom } from "effect/crypto"
import * as LogTimeline from "./LogTimeline.ts"

const node = (name: string) => NodeName.make(name)

const home = node("shane")

const encodeFlow = Schema.encodeEffect(Schema.toCodecJson(Flow))

const entry = Effect.fnUntraced(function* (kind: FactKind, data: Json) {
  const at = yield* DateTime.now
  const id = yield* generateId(FactId)
  const made: NewFact = { id, at, kind, data }

  return made
})

const sent = Effect.fnUntraced(function* (text: string) {
  const at = yield* DateTime.now
  const id = yield* generateId(MessageId)

  const flow: Flow = {
    _tag: "MessageSent",
    at,
    from: node("storm-window"),
    to: node("storm-pm"),
    along: "talks",
    text,
    id
  }

  const data = yield* encodeFlow(flow).pipe(Effect.orDie)

  return { entry: yield* entry(flowKind, data), id }
})

const appended = Effect.fnUntraced(function* (text: string) {
  const log = yield* FactLog
  const made = yield* sent(text)
  yield* log.append([made.entry]).pipe(Effect.orDie)
})

const read = Effect.fnUntraced(function* (made: NewFact) {
  const definition = yield* Graph.use((graph) => graph.definition)

  return LogTimeline.factOf(definition, home, made)
})

const readFlow = (flow: Flow) =>
  encodeFlow(flow).pipe(
    Effect.orDie,
    Effect.flatMap((data) => entry(flowKind, data)),
    Effect.flatMap(read)
  )

const services = Layer.mergeAll(
  FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(":memory:"))),
  GraphFake.layer,
  SecureRandom.layerWebCrypto
)

const timeline = LogTimeline.layer(home)

const texts = (facts: ReadonlyArray<{ readonly text: string }>) => facts.map((fact) => fact.text)

describe("the timeline over the fact log", () => {
  it.live("a sent message is a message row by its sender, in the sender's slice, pointing at the message", () =>
    Effect.gen(function* () {
      const { entry: made, id } = yield* sent("Can the sidebar ship today?")
      const fact = yield* read(made)

      assert.strictEqual(fact.kind, "message")
      assert.deepStrictEqual(fact.actor, { _tag: "Node", node: node("storm-window") })
      assert.strictEqual(fact.slice, node("storm"))
      assert.strictEqual(fact.text, "to storm-pm: Can the sidebar ship today?")
      assert.deepStrictEqual(fact.ref, { _tag: "MessageRef", id, from: node("storm-window"), to: node("storm-pm") })
    }).pipe(Effect.provide(services), Effect.scoped)
  )

  it.live("an agent's session start is a session row by that agent, in its slice", () =>
    Effect.gen(function* () {
      const fact = yield* Effect.flatMap(entry(sessionStarted, { agent: "storm-lead", session: "s-1" }), read)

      assert.strictEqual(fact.kind, "session")
      assert.deepStrictEqual(fact.actor, { _tag: "Node", node: node("storm-lead") })
      assert.strictEqual(fact.slice, node("storm"))
      assert.strictEqual(fact.text, "started a Claude session")
    }).pipe(Effect.provide(services), Effect.scoped)
  )

  it.live("a renewal is a Lease row by its holder, and a lapsed release stays a queue row naming why", () =>
    Effect.gen(function* () {
      const at = yield* DateTime.now
      const id = yield* generateId(MessageId)
      const about = { at, queue: node("storm-queue"), holder: node("worker"), item: "ST-140", id }
      const renewed = yield* encodeFlow({ _tag: "ItemRenewed", ...about, until: at }).pipe(Effect.orDie)

      const lapsed = yield* encodeFlow({ _tag: "ItemReleased", ...about, by: node("storm-queue"), lapsed: at }).pipe(
        Effect.orDie
      )

      const renewal = yield* Effect.flatMap(entry(flowKind, renewed), read)
      const release = yield* Effect.flatMap(entry(flowKind, lapsed), read)

      assert.deepStrictEqual([renewal.kind, renewal.actor], ["lease", { _tag: "Node", node: node("worker") }])
      assert.strictEqual(release.kind, "queue")
      assert.strictEqual(
        release.text,
        "put ST-140 back in storm-queue, taking it from worker, whose lease ran out with no progress"
      )
    }).pipe(Effect.provide(services), Effect.scoped)
  )

  it.live("a graph edit is a node row by the graph, in the edited node's slice", () =>
    Effect.gen(function* () {
      const fact = yield* Effect.flatMap(entry(editKind, { _tag: "RemoveNode", name: "storm-lead" }), read)

      assert.strictEqual(fact.kind, "node")
      assert.deepStrictEqual(fact.actor, { _tag: "System", name: "graph" })
      assert.strictEqual(fact.slice, node("storm"))
      assert.strictEqual(fact.text, "removed storm-lead")
    }).pipe(Effect.provide(services), Effect.scoped)
  )

  it.live("a kind the timeline does not know is still a plain row, named by its kind", () =>
    Effect.gen(function* () {
      const fact = yield* Effect.flatMap(entry(FactKind.make("billing.charged"), { amount: 3 }), read)

      assert.strictEqual(fact.kind, "other")
      assert.deepStrictEqual(fact.actor, { _tag: "System", name: "billing" })
      assert.strictEqual(fact.slice, home)
      assert.strictEqual(fact.text, "billing.charged")
    }).pipe(Effect.provide(services), Effect.scoped)
  )

  it.live("a kind the timeline does not know is credited to the agent its data names, in that agent's slice", () =>
    Effect.gen(function* () {
      const fact = yield* Effect.flatMap(
        entry(FactKind.make("agent.secret-stored"), { agent: "storm-pm", entry: { _tag: "SecretStored" } }),
        read
      )

      assert.strictEqual(fact.kind, "other")
      assert.deepStrictEqual(fact.actor, { _tag: "Node", node: node("storm-pm") })
      assert.strictEqual(fact.slice, node("storm"))
      assert.strictEqual(fact.text, "agent.secret-stored")
    }).pipe(Effect.provide(services), Effect.scoped)
  )

  it.live("a known kind whose data does not decode falls back to a plain row", () =>
    Effect.gen(function* () {
      const fact = yield* Effect.flatMap(entry(sessionStarted, { nobody: true }), read)

      assert.strictEqual(fact.kind, "other")
      assert.strictEqual(fact.text, "agent.session-started")
    }).pipe(Effect.provide(services), Effect.scoped)
  )

  it.live("what the log held before the timeline started is listed newest first", () =>
    Effect.gen(function* () {
      yield* appended("first")
      yield* appended("second")

      const facts = yield* Timeline.use((found) => found.facts({})).pipe(Effect.provide(timeline))

      assert.deepStrictEqual(texts(facts), ["to storm-pm: second", "to storm-pm: first"])
    }).pipe(Effect.provide(services), Effect.scoped)
  )

  it.live("watching gives the past oldest first, then each new fact once, in the order it happened", () =>
    Effect.gen(function* () {
      yield* appended("first")
      yield* appended("second")

      const watched = yield* Effect.gen(function* () {
        const found = yield* Timeline
        const rows = yield* found.factsLive({}).pipe(Stream.take(3), Stream.runCollect, Effect.forkScoped)
        yield* appended("third")

        return yield* Fiber.join(rows)
      }).pipe(Effect.scoped, Effect.provide(timeline))

      assert.deepStrictEqual(texts(watched), ["to storm-pm: first", "to storm-pm: second", "to storm-pm: third"])
    }).pipe(Effect.provide(services), Effect.scoped)
  )

  it.effect("shows a recorded decision under its own kind with why and alternatives, and a mark as Shane's", () =>
    Effect.gen(function* () {
      const graph = yield* Graph

      const decided = yield* graph.record(node("storm-pm"), {
        kind: decisionKind,
        text: "Keep the composer at the bottom",
        why: "Thumbs reach it",
        alternatives: ["A floating button"]
      })

      const marked = yield* graph.mark(
        { event: decided.id, kind: decisionKind, mark: Mark.make("question"), note: "Why not both?" },
        owner
      )

      const decision = yield* readFlow(decided)
      const mark = yield* readFlow(marked)

      assert.deepStrictEqual(
        [decision.actor, decision.kind, decision.text, decision.event],
        [
          { _tag: "Node", node: node("storm-pm") },
          "decision",
          "Keep the composer at the bottom",
          { id: decided.id, why: "Thumbs reach it", alternatives: ["A floating button"] }
        ]
      )
      assert.deepStrictEqual(
        [mark.actor, mark.kind, mark.text, mark.marked],
        [
          owner,
          "mark",
          "marked question: Why not both?",
          { event: decided.id, kind: "decision", mark: "question", note: "Why not both?" }
        ]
      )
    }).pipe(Effect.provide(services))
  )
})

const storedAt = "2026-11-30T09:00:00.000Z"

const storedShapes: ReadonlyArray<readonly [string, Json]> = [
  [
    "a message from the Human node, from before messages named their sender",
    {
      _tag: "MessageSent",
      at: storedAt,
      from: "shane",
      to: "storm-window",
      along: "talks",
      text: "Ship it",
      id: "019ad3a0-0000-7000-8000-000000000001"
    }
  ],
  [
    "an event the Human node recorded",
    {
      _tag: "EventRecorded",
      at: storedAt,
      id: "019ad3a0-0000-7000-8000-000000000002",
      node: "shane",
      kind: "decision",
      text: "Hold the deploy until the PM says go"
    }
  ],
  [
    "a message through a window, signed by the person",
    {
      _tag: "MessageSent",
      at: storedAt,
      from: "storm-window",
      to: "storm-pm",
      along: "talks",
      text: "Ship the timeline",
      id: "019ad3a0-0000-7000-8000-000000000003",
      sender: { _tag: "Person", handle: "shane", name: "Shane", role: "owner" }
    }
  ],
  [
    "a mark signed under the handle as its name, before display names were used",
    {
      _tag: "EventMarked",
      at: storedAt,
      event: "019ad3a0-0000-7000-8000-000000000002",
      kind: "decision",
      mark: "fine",
      by: { _tag: "Person", handle: "shane", name: "shane", role: "owner" }
    }
  ]
]

describe("one person, one actor", () => {
  it.effect.each(storedShapes)("%s is credited to Shane, the person", ([, data]) =>
    Effect.gen(function* () {
      const fact = yield* Effect.flatMap(entry(flowKind, data), read)

      assert.deepStrictEqual(fact.actor, owner)
    }).pipe(Effect.provide(services))
  )

  it.effect("an agent and a queue keep their own actors", () =>
    Effect.gen(function* () {
      const agent = yield* Effect.flatMap(
        entry(flowKind, {
          _tag: "MessageSent",
          at: storedAt,
          from: "storm-pm",
          to: "storm-lead",
          along: "talks",
          text: "Over to you",
          id: "019ad3a0-0000-7000-8000-000000000004"
        }),
        read
      )

      const queue = yield* Effect.flatMap(
        entry(flowKind, { _tag: "ItemEnqueued", at: storedAt, queue: "storm-queue", item: "Ship it" }),
        read
      )

      assert.deepStrictEqual(
        [agent.actor, queue.actor],
        [
          { _tag: "Node", node: node("storm-pm") },
          { _tag: "Node", node: node("storm-queue") }
        ]
      )
    }).pipe(Effect.provide(services))
  )
})
