import { assert, describe, it } from "@effect/vitest"
import { NodeActor } from "@storm/kernel/Actor.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { Effect, Fiber, Schema, Stream } from "effect"
import { Definition } from "./Definition.ts"
import { EventKind, decisionKind } from "./Events.ts"
import * as Fake from "./Fake.ts"
import { Graph } from "./Graph.ts"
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

  it("gives each kind the marks it declares: a decision fine, question or terrible, a custom kind its own, and none when it declares none", () => {
    assert.deepStrictEqual<ReadonlyArray<string>>(marksOf(team, decisionKind), ["fine", "question", "terrible"])
    assert.deepStrictEqual<ReadonlyArray<string>>(marksOf(team, EventKind.make("shipped")), ["verified", "rolled-back"])
    assert.deepStrictEqual<ReadonlyArray<string>>(marksOf(team, EventKind.make("risk")), [])
    assert.deepStrictEqual<ReadonlyArray<string>>(marksOf(team, EventKind.make("unknown")), [])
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
