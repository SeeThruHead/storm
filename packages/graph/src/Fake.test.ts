import { assert, describe, it } from "@effect/vitest"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Duration, Effect, Fiber, Stream } from "effect"
import { TestClock } from "effect/testing"
import * as Fake from "./Fake.ts"
import { Role } from "./Definition.ts"
import type { Flow } from "./Flow.ts"
import { Graph } from "./Graph.ts"

const slicesShown = Effect.map(
  Graph.use((graph) => graph.slices),
  (slices) => slices.map((slice) => `${slice.display}: ${slice.process.name} (${slice.boundary})`)
)

const describeFlow = (flow: Flow): string => {
  switch (flow._tag) {
    case "MessageSent":
      return `${flow.from} -${flow.along}-> ${flow.to}`
    case "ItemEnqueued":
      return `${flow.item} into ${flow.queue}`
    case "ItemTaken":
      return `${flow.by} takes ${flow.item}`
    case "ItemReleased":
      return `${flow.by} puts ${flow.item} back`
    case "ItemRenewed":
      return `${flow.holder} keeps ${flow.item}`
    case "MachineChanged":
      return `${flow.machine} ${flow.from} to ${flow.to}`
    case "NodeUp":
      return `${flow.node} up`
    case "NodeAsleep":
      return `${flow.node} asleep`
    case "NodeDown":
      return `${flow.node} down`
    case "MessageDeadLettered":
      return `${flow.to} gave up on a message from ${flow.from}`
    case "MessageResent":
      return `a parked message resent to ${flow.to}`
    case "LetterOpened":
      return `${flow.node} opened a letter`
    case "EventRecorded":
      return `${flow.node} recorded a ${flow.kind}: ${flow.text}`
    case "EventMarked":
      return `an event marked ${flow.mark}`
    case "MessageUndelivered":
      return `${flow.to} did not take ${flow.id}: ${flow.reason}`
  }
}

const mentionsSidebar = (flow: Flow): boolean => textOf(flow).includes("ship the sidebar")

const textOf = (flow: Flow): string => {
  if (flow._tag === "MessageSent") return flow.text
  if (flow._tag === "ItemEnqueued") return flow.item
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
      yield* graph.apply({ _tag: "Connect", edge: { kind: "talks", from: keeper, to: worker } }, owner)
      const watching = yield* graph.flow.pipe(
        Stream.filter((flow) => flow._tag === "LetterOpened"),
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
        flow._tag === "LetterOpened" ? [flow.node] : []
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
        {
          _tag: "AddNode",
          name: reviewer,
          node: { _tag: "Agent", in: NodeName.make("storm"), role: Role.make("reviewer") }
        },
        owner
      )
      const wired = yield* graph.apply({ _tag: "Connect", edge }, owner)
      const removed = yield* graph.apply({ _tag: "RemoveNode", name: reviewer }, owner)
      const refused = yield* Effect.flip(graph.apply({ _tag: "Connect", edge }, owner))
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
