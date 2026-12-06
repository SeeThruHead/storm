import { assert, describe, it } from "@effect/vitest"
import { NodeActor } from "@storm/kernel/Actor.ts"
import { MarkId, NodeName } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { Effect, Exit, Fiber, Schema, Stream } from "effect"
import { TestClock } from "effect/testing"
import { Definition } from "./Definition.ts"
import { EventKind, decisionKind } from "./Events.ts"
import * as Fake from "./Fake.ts"
import { Graph } from "./Graph.ts"
import * as Defaults from "./Defaults.ts"
import { expand } from "./Preset.ts"
import { marksOf, mayEmit, taxonomyOf } from "./Taxonomy.ts"

const graphOf = Schema.decodeUnknownSync(Definition)

const team = graphOf({
  nodes: {
    shane: { _tag: "Human", display: "Shane" },
    "storm-window": { _tag: "Window", owner: "shane" },
    "storm-pm": { _tag: "Agent", role: "PM" },
    "storm-queue": { _tag: "Queue", display: "tickets" }
  },
  edges: [],
  events: {
    risk: { label: "Risk", description: "What could go wrong.", emittedBy: ["Agent"] },
    shipped: {
      label: "Shipped",
      description: "Something went live.",
      emittedBy: ["storm-queue"],
      marks: ["verified", "rolled-back"]
    }
  }
})

const name = NodeName.make

const storm = graphOf({
  nodes: {
    shane: { _tag: "Human", display: "Shane" },
    storm: { _tag: "Group", level: "slice", display: "Storm", boundary: "home" }
  },
  edges: []
})

const declaring = (kind: string) =>
  Schema.decodeExit(Definition)({
    nodes: {},
    edges: [],
    events: { [kind]: { label: kind, description: "", emittedBy: ["Agent"] } }
  })

const kinds = (definition: Definition) => taxonomyOf(definition).map((entry) => entry.kind)

const eventNames = Schema.Array(EventKind.check(Schema.isMaxLength(12)))

describe("the event taxonomy", () => {
  it("is the graph's own kinds plus the built-in kinds of the node kinds it holds", () => {
    assert.sameMembers(kinds(team), ["risk", "shipped", "decision"])
    assert.deepStrictEqual(kinds(graphOf({ nodes: { shane: { _tag: "Human", display: "Shane" } }, edges: [] })), [])
  })

  it.prop(
    "lists every declared kind exactly once, whatever the graph declares",
    { declared: eventNames },
    ({ declared }) => {
      const events = Object.fromEntries(declared.map((kind) => [kind, { label: kind, description: "", emittedBy: [] }]))
      const listed = kinds({ ...team, events })

      assert.strictEqual(new Set(listed).size, listed.length)
      assert.includeMembers(listed, [...declared, decisionKind])
    }
  )

  it("gives a decision no marks in code, a custom kind its own, and none to a kind that declares none", () => {
    assert.deepStrictEqual(marksOf(team, decisionKind), [])
    assert.deepStrictEqual<ReadonlyArray<string>>(marksOf(team, EventKind.make("shipped")), ["verified", "rolled-back"])
    assert.deepStrictEqual(marksOf(team, EventKind.make("risk")), [])
    assert.deepStrictEqual(marksOf(team, EventKind.make("unknown")), [])
  })

  it("takes a decision's fine, question and terrible from the default preset, and a graph's own decision marks win", () => {
    const withPreset = expand(storm, Defaults.processes, name("shane"))
    const ownMarks = expand(
      {
        ...storm,
        events: { [decisionKind]: { label: "Call", description: "", emittedBy: ["Agent"], marks: [Mark.make("ok")] } }
      },
      Defaults.processes,
      name("shane")
    )

    assert.deepStrictEqual(marksOf(storm, decisionKind), [])
    assert.deepStrictEqual<ReadonlyArray<string>>(marksOf(withPreset, decisionKind), ["fine", "question", "terrible"])
    assert.deepStrictEqual<ReadonlyArray<string>>(marksOf(ownMarks, decisionKind), ["ok"])
  })

  it("refuses a custom kind named like one of the Timeline's own kinds, so their filters can't merge", () => {
    assert.isTrue(Exit.isFailure(declaring("message")))
    assert.isTrue(Exit.isFailure(declaring("error")))
    assert.isTrue(Exit.isFailure(declaring("plan")))
    assert.isTrue(Exit.isFailure(declaring("Not A Slug")))
    assert.isTrue(Exit.isSuccess(declaring("risk")))
  })

  it("lets a node record a kind its node kind has built in, or one the graph gives its kind or its name", () => {
    assert.isTrue(mayEmit(team, name("storm-pm"), decisionKind))
    assert.isTrue(mayEmit(team, name("storm-pm"), EventKind.make("risk")))
    assert.isTrue(mayEmit(team, name("storm-queue"), EventKind.make("shipped")))
    assert.isFalse(mayEmit(team, name("storm-window"), decisionKind))
    assert.isFalse(mayEmit(team, name("storm-pm"), EventKind.make("shipped")))
    assert.isFalse(mayEmit(team, name("nobody"), decisionKind))
  })
})

const onceId = MarkId.make("019ad3a0-0000-7000-8000-0000000000a1")

describe("recording and marking events", () => {
  it.effect(
    "records a decision that travels no edge, refuses a kind the node lacks, signs a mark and refuses one its kind lacks",
    () =>
      Effect.gen(function* () {
        const graph = yield* Graph
        const lead = NodeActor.make({ node: name("storm-lead") })
        const watching = yield* graph.flow.pipe(
          Stream.filter((flow) => flow._tag === "EventRecorded" || flow._tag === "EventMarked"),
          Stream.take(2),
          Stream.runCollect,
          Effect.forkScoped
        )
        yield* Effect.yieldNow
        const decided = yield* graph.record(name("storm-pm"), {
          kind: decisionKind,
          text: "Keep the composer at the bottom",
          why: "Thumbs reach it on a phone",
          alternatives: ["A floating button"]
        })
        const refused = yield* Effect.flip(graph.record(name("storm-window"), { kind: decisionKind, text: "No" }))
        const marked = yield* graph.mark(
          { event: decided.id, kind: decisionKind, mark: Mark.make("terrible"), note: "Not on desktop" },
          lead
        )
        const wrongMark = yield* Effect.flip(
          graph.mark({ event: decided.id, kind: decisionKind, mark: Mark.make("handled"), note: undefined }, lead)
        )
        const seen = yield* Fiber.join(watching)
        const taxonomy = yield* graph.taxonomy

        assert.deepStrictEqual(
          Array.from(seen).map((flow) => flow._tag),
          ["EventRecorded", "EventMarked"]
        )
        assert.strictEqual(refused._tag, "EventRefused")
        assert.strictEqual(wrongMark._tag, "MarkRefused")
        assert.deepStrictEqual(
          [marked.event, marked.mark, marked.note, marked.by],
          [decided.id, "terrible", "Not on desktop", lead]
        )
        assert.includeMembers(
          taxonomy.map((entry) => entry.kind),
          ["decision", "risk"]
        )
      }).pipe(Effect.scoped, Effect.provide(Fake.layer))
  )
})

describe("a mark sent with an id", () => {
  it.effect("is kept once however many times it is sent, and every send answers with that mark", () =>
    Effect.gen(function* () {
      const graph = yield* Graph
      const lead = NodeActor.make({ node: name("storm-lead") })
      const decided = yield* graph.record(name("storm-pm"), { kind: decisionKind, text: "Ship on Friday" })
      const watching = yield* graph.flow.pipe(
        Stream.filter((flow) => flow._tag === "EventMarked"),
        Stream.interruptWhen(Effect.sleep("200 millis")),
        Stream.runCollect,
        Effect.forkScoped
      )
      yield* Effect.yieldNow
      const request = { event: decided.id, kind: decisionKind, mark: Mark.make("terrible"), id: onceId }
      const first = yield* graph.mark(request, lead)
      const again = yield* graph.mark(request, lead)
      yield* TestClock.adjust("1 second")
      const seen = yield* Fiber.join(watching)

      assert.deepStrictEqual(again, first)
      assert.strictEqual(Array.from(seen).length, 1)
    }).pipe(Effect.scoped, Effect.provide(Fake.layer))
  )
})
