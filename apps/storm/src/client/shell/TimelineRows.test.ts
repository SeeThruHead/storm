import { assert, describe, it } from "@effect/vitest"
import { FactId, NodeName } from "@storm/kernel/Ids.ts"
import type { Fact, FactKind } from "@storm/timeline/Fact.ts"
import { DateTime } from "effect"
import { counts, everything, kept, lines, waiting } from "./TimelineRows.ts"
import type { Reading } from "./TimelineRows.ts"

const ids = [
  "018f0000-0000-7000-8000-000000000001",
  "018f0000-0000-7000-8000-000000000002",
  "018f0000-0000-7000-8000-000000000003",
  "018f0000-0000-7000-8000-000000000004"
]

const fact = (index: number, kind: FactKind, actor: string, at: string): Fact => ({
  id: FactId.make(ids[index] ?? ""),
  at: DateTime.makeUnsafe(at),
  slice: NodeName.make("storm"),
  actor: { _tag: "Node", node: NodeName.make(actor) },
  kind,
  text: `${actor} ${kind} ${index}`,
  ref: { _tag: "RoomRef", slice: NodeName.make("storm") }
})

const facts: ReadonlyArray<Fact> = [
  fact(0, "message", "storm-pm", "2026-12-05T23:30:00Z"),
  fact(1, "queue", "storm-queue", "2026-12-06T09:00:00Z"),
  fact(2, "message", "storm-lead", "2026-12-06T09:30:00Z"),
  fact(3, "error", "storm-pm", "2026-12-06T10:15:00Z")
]

const texts = (shown: ReadonlyArray<{ readonly fact: Fact }>) => shown.map((line) => line.fact.text)

describe("timeline rows", () => {
  it("shows every fact newest first, with a day heading where the day changes", () => {
    const shown = lines(everything, facts)
    assert.deepStrictEqual(texts(shown), [
      "storm-pm error 3",
      "storm-lead message 2",
      "storm-queue queue 1",
      "storm-pm message 0"
    ])
    assert.deepStrictEqual(
      shown.map((line) => line.day),
      ["2026-12-06", null, null, "2026-12-05"]
    )
  })

  it("narrows to the picked kinds and agent, and counts kinds within the agent and time", () => {
    const reading = { ...everything, kinds: ["message" as const], agent: "storm-pm" }
    assert.deepStrictEqual(texts(lines(reading, facts)), ["storm-pm message 0"])
    assert.deepStrictEqual(
      counts(reading, facts)
        .filter((count) => count.label.endsWith(" 1"))
        .map((count) => count.category),
      ["message", "error"]
    )
  })

  it("keeps the window measured from the newest fact", () => {
    assert.deepStrictEqual(texts(lines({ ...everything, since: "hour" }, facts)), [
      "storm-pm error 3",
      "storm-lead message 2"
    ])
    assert.strictEqual(lines({ ...everything, since: "today" }, facts).length, 3)
  })

  it("holds facts that arrive while paused behind a count, until caught up", () => {
    const paused = { ...everything, seen: 2 }
    assert.deepStrictEqual(texts(lines(paused, facts)), ["storm-queue queue 1", "storm-pm message 0"])
    assert.strictEqual(waiting(paused, facts), 2)
    assert.strictEqual(waiting({ ...paused, agent: "storm-lead" }, facts), 1)
    assert.strictEqual(waiting(everything, facts), 0)
  })

  it("keeps a fact once however often it arrives", () => {
    const again = fact(3, "error", "storm-pm", "2026-12-06T10:15:00Z")
    const twice = kept(kept(facts, again), again)
    assert.strictEqual(twice.length, facts.length)
  })
})

describe("timeline levels", () => {
  const groups = ["storm", "homelab"]
  const actors = ["storm-pm", "storm-lead", "homelab-keeper"]
  const many: ReadonlyArray<Fact> = ids.flatMap((id, index) =>
    actors.map((actor, at) => ({
      ...fact(index, "message", actor, `2026-12-06T0${at}:${10 + index}:00Z`),
      id: FactId.make(`${id.slice(0, -2)}${index}${at}`),
      slice: NodeName.make(groups[at % 2] ?? "storm")
    }))
  )

  it("everything shows every fact, one group only that group's, one agent only what that agent did", () => {
    const shownAt = (level: Reading["level"]) => lines({ ...everything, level }, many).map((line) => line.fact)

    assert.strictEqual(shownAt({ _tag: "Everything" }).length, many.length)
    assert.isTrue(
      shownAt({ _tag: "OneGroup", group: NodeName.make("homelab") }).every((one) => one.slice === "homelab")
    )
    assert.strictEqual(
      shownAt({ _tag: "OneGroup", group: NodeName.make("homelab") }).length,
      many.filter((one) => one.slice === "homelab").length
    )
    assert.isTrue(
      shownAt({ _tag: "OneAgent", agent: NodeName.make("storm-lead") }).every(
        (one) => one.actor._tag === "Node" && one.actor.node === "storm-lead"
      )
    )
    assert.strictEqual(shownAt({ _tag: "OneAgent", agent: NodeName.make("storm-lead") }).length, ids.length)
  })
})
