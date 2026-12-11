import { assert, describe, it } from "@effect/vitest"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Duration, Effect, Fiber, Stream } from "effect"
import { TestClock } from "effect/testing"
import * as Fake from "./Fake.ts"
import { Node, Role } from "./Definition.ts"
import { Edit } from "./Edit.ts"
import { Flow } from "./Flow.ts"
import { Graph } from "./Graph.ts"

const slicesShown = Effect.map(
  Graph.use((graph) => graph.slices),
  (slices) => slices.map((slice) => `${slice.display}: ${slice.process.name} (${slice.boundary})`)
)

const describeFlow = Flow.match({
  MessageSent: (sent) => `${sent.from} -${sent.along}-> ${sent.to}`,
  ItemEnqueued: (enqueued) => `${enqueued.item} into ${enqueued.queue}`,
  ItemTaken: (taken) => `${taken.by} takes ${taken.item}`,
  ItemReleased: (released) => `${released.by} puts ${released.item} back`,
  ItemRenewed: (renewed) => `${renewed.holder} keeps ${renewed.item}`,
  MachineChanged: (change) => `${change.machine} ${change.from} to ${change.to}`,
  NodeUp: (up) => `${up.node} up`,
  NodeAsleep: (asleep) => `${asleep.node} asleep`,
  NodeDown: (down) => `${down.node} down`,
  MessageDeadLettered: (dead) => `${dead.to} gave up on a message from ${dead.from}`,
  MessageResent: (resent) => `a parked message resent to ${resent.to}`,
  LetterOpened: (letter) => `${letter.node} opened a letter`,
  EventRecorded: (event) => `${event.node} recorded a ${event.kind}: ${event.text}`,
  EventMarked: (marked) => `an event marked ${marked.mark}`,
  MessageUndelivered: (undelivered) => `${undelivered.to} did not take ${undelivered.id}: ${undelivered.reason}`
})

const mentionsSidebar = (flow: Flow): boolean => textOf(flow).includes("ship the sidebar")

const textOf = (flow: Flow): string => {
  if (Flow.isAnyOf(["MessageSent"])(flow)) return flow.text

  if (Flow.isAnyOf(["ItemEnqueued"])(flow)) return flow.item

  return ""
}

const watchFlow = Effect.fnUntraced(function* (count: number) {
  const graph = yield* Graph

  return yield* graph.flow.pipe(
    Stream.take(count),
    Stream.runCollect,
    Effect.map((seen): ReadonlyArray<Flow> => Array.from(seen)),
    Effect.forkChild,
    Effect.tap(() => Effect.yieldNow)
  )
})

describe("the Graph fake", () => {
  it.effect("starts with mockup-4's slices, each running its own process or the shared preset", () =>
    Effect.gen(function* () {
      const slices = yield* slicesShown

      assert.deepStrictEqual(slices, [
        "Storm: pm-preset (home)",
        "Homelab: lead-workers (home)",
        "Media: pm-preset (home)",
        "Atlas: chat-per-worktree (work)",
        "Beacon: pm-preset (work)"
      ])
    }).pipe(Effect.provide(Fake.layer))
  )

  it.effect("grows the Research slice when the clock reaches it, and tells watchers", () =>
    Effect.gen(function* () {
      const graph = yield* Graph
      const watching = yield* graph.definitionChanges.pipe(Stream.take(2), Stream.runCollect, Effect.forkChild)

      yield* TestClock.adjust(Duration.subtract(Fake.researchArrives, Duration.seconds(1)))
      const before = yield* slicesShown
      yield* TestClock.adjust(Duration.seconds(1))
      const after = yield* slicesShown
      const seen = yield* Fiber.join(watching)

      assert.notInclude(before, "Research: pm-preset (home)")
      assert.include(after, "Research: pm-preset (home)")
      assert.deepStrictEqual(
        Array.from(seen, (definition) => "research-scout" in definition.nodes),
        [false, true]
      )
    }).pipe(Effect.provide(Fake.layer))
  )

  it.effect("serves the slices-only mapping and the processes slices fall back to", () =>
    Effect.gen(function* () {
      const graph = yield* Graph
      const mapping = yield* graph.mapping
      const processes = yield* graph.processes

      assert.strictEqual(mapping.name, "Slices only")
      assert.deepStrictEqual(mapping.rules[0]?.place.sidebar, { as: "entry", rollup: "running" })
      assert.strictEqual(processes.fallback, "pm-preset")
    }).pipe(Effect.provide(Fake.layer))
  )

  it.effect(
    "a message typed in the storm window reaches the PM, who answers, passes it on, and the lead queues it",
    () =>
      Effect.gen(function* () {
        const graph = yield* Graph

        const watching = yield* graph.flow.pipe(
          Stream.filter(mentionsSidebar),
          Stream.take(4),
          Stream.runCollect,
          Effect.forkScoped
        )

        yield* TestClock.adjust(Duration.millis(1))
        const sent = yield* graph.sendFromWindow(NodeName.make("storm-window"), "ship the sidebar", owner)
        yield* TestClock.adjust(Duration.times(Fake.answerDelay, 3))
        const seen = yield* Fiber.join(watching)
        const refused = yield* Effect.flip(graph.sendFromWindow(NodeName.make("shane"), "hello", owner))

        assert.deepStrictEqual(
          sent.map((message) => message.to),
          ["storm-pm"]
        )
        assert.deepStrictEqual(Array.from(seen).map(describeFlow), [
          "storm-window -talks-> storm-pm",
          "storm-pm -talks-> storm-window",
          "storm-pm -talks-> storm-lead",
          "ship the sidebar into storm-queue"
        ])
        assert.strictEqual(refused._tag, "NotAWindow")
      }).pipe(Effect.provide(Fake.layer))
  )

  it.effect("an awake agent opens a letter passed on to it, and an asleep one leaves it on its way", () =>
    Effect.gen(function* () {
      const graph = yield* Graph
      const keeper = NodeName.make("homelab-keeper")
      const worker = NodeName.make("homelab-worker")
      yield* TestClock.adjust(Duration.seconds(18))
      yield* graph.apply(Edit.cases.Connect.make({ edge: { kind: "talks", from: keeper, to: worker } }), owner)

      const watching = yield* graph.flow.pipe(
        Stream.filter((flow) => Flow.isAnyOf(["LetterOpened"])(flow)),
        Stream.interruptWhen(Effect.sleep(Duration.times(Fake.answerDelay, 5))),
        Stream.runCollect,
        Effect.forkScoped
      )

      yield* TestClock.adjust(Duration.millis(1))
      yield* graph.sendFromWindow(NodeName.make("storm-window"), "for the lead", owner)
      yield* graph.sendFromWindow(NodeName.make("homelab-window"), "for the sleeping worker", owner)
      yield* TestClock.adjust(Duration.times(Fake.answerDelay, 5))
      const opened = yield* Fiber.join(watching)

      const by = Array.from(opened).flatMap((flow): ReadonlyArray<string> =>
        Flow.isAnyOf(["LetterOpened"])(flow) ? [flow.node] : []
      )

      assert.includeMembers(by, ["storm-pm", "storm-lead", "homelab-keeper"])
      assert.notInclude(by, "homelab-worker")
    }).pipe(Effect.scoped, Effect.provide(Fake.layer))
  )

  it.effect("flows along the edges in the same order every cycle, research coming up on the way", () =>
    Effect.gen(function* () {
      const watching = yield* watchFlow(8 + 5 + 8)

      yield* TestClock.adjust(Duration.times(Fake.flowPeriod, 2))
      const seen = yield* Fiber.join(watching)

      const cycle = [
        "shane -talks-> storm-pm",
        "storm-pm -talks-> storm-lead",
        "ST-140 into storm-queue",
        "storm-workers takes ST-140",
        "pr open to review",
        "nightly -wakes-> storm-lead"
      ]

      assert.deepStrictEqual(seen.map(describeFlow), [
        ...cycle,
        "research up",
        "research-pm up",
        "research-scout up",
        "research-questions up",
        "research-window up",
        "homelab-worker asleep",
        "pr review to merged",
        ...cycle,
        "homelab-worker asleep",
        "pr review to merged"
      ])
    }).pipe(Effect.provide(Fake.layer))
  )

  it.effect("rewires through apply, shows nodes coming up and going down, and refuses a dangling edge", () =>
    Effect.gen(function* () {
      const graph = yield* Graph
      const watching = yield* watchFlow(2)
      const reviewer = NodeName.make("storm-reviewer")
      const edge = { kind: "talks", from: NodeName.make("storm-lead"), to: reviewer } as const

      yield* graph.apply(
        Edit.cases.AddNode.make({
          name: reviewer,
          node: Node.cases.Agent.make({ in: NodeName.make("storm"), role: Role.make("reviewer") })
        }),
        owner
      )
      const wired = yield* graph.apply(Edit.cases.Connect.make({ edge }), owner)
      const removed = yield* graph.apply(Edit.cases.RemoveNode.make({ name: reviewer }), owner)
      const refused = yield* Effect.flip(graph.apply(Edit.cases.Connect.make({ edge }), owner))
      const seen = yield* Fiber.join(watching)
      const now = yield* graph.definition

      assert.isTrue(wired.edges.some((candidate) => candidate.to === reviewer))
      assert.isFalse(removed.edges.some((candidate) => candidate.to === reviewer))
      assert.strictEqual(refused._tag, "EditRefused")
      assert.deepStrictEqual(seen.map(describeFlow), ["storm-reviewer up", "storm-reviewer down"])
      assert.deepStrictEqual(now, removed)
    }).pipe(Effect.provide(Fake.layer))
  )
})
