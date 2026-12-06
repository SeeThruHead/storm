import { assert, describe, it } from "@effect/vitest"
import { DateTime, Duration, Schema } from "effect"
import { Arrival, settle, waitingLine } from "./Presses.ts"
import type { Press } from "./Presses.ts"

const needs: Readonly<Record<string, ReadonlyArray<Arrival>>> = {
  "%": ["graph", "terminals"],
  s: ["graph"],
  l: ["preferences"],
  "/": []
}

const needsOf = (key: string): ReadonlyArray<Arrival> => needs[key] ?? []

const Step = Schema.Union([
  Schema.TaggedStruct("Pressed", { key: Schema.Literals(["%", "s", "l", "/"]) }),
  Schema.TaggedStruct("Arrived", { arrival: Arrival }),
  Schema.TaggedStruct("Waited", { seconds: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 15 })) })
])
type Step = typeof Step.Type

type World = {
  readonly queue: ReadonlyArray<Press>
  readonly arrived: ReadonlyArray<Arrival>
  readonly now: DateTime.Utc
  readonly pressed: number
  readonly run: ReadonlyArray<number>
  readonly refused: ReadonlyArray<number>
}

const start: World = {
  queue: [],
  arrived: [],
  now: DateTime.makeUnsafe(1_800_000_000_000),
  pressed: 0,
  run: [],
  refused: []
}

const changed = (world: World, step: Step): World => {
  if (step._tag === "Pressed") {
    return {
      ...world,
      queue: [...world.queue, { seq: world.pressed, key: step.key, at: world.now }],
      pressed: world.pressed + 1
    }
  }
  if (step._tag === "Arrived") return { ...world, arrived: [...new Set([...world.arrived, step.arrival])] }
  return { ...world, now: DateTime.addDuration(world.now, Duration.seconds(step.seconds)) }
}

const drained = (world: World): World => {
  const settled = settle(world.queue, world.arrived, needsOf, world.now)
  return {
    ...world,
    queue: settled.kept,
    run: [...world.run, ...settled.run.map((press) => press.seq)],
    refused: [...world.refused, ...settled.refused.map((press) => press.seq)]
  }
}

const played = (steps: ReadonlyArray<Step>): World =>
  steps.reduce((world, step) => drained(changed(world, step)), start)

const everything: ReadonlyArray<Step> = [
  { _tag: "Arrived", arrival: "graph" },
  { _tag: "Arrived", arrival: "terminals" },
  { _tag: "Arrived", arrival: "preferences" }
]

describe("keys pressed while the page loads", () => {
  it.prop(
    "every press is run once or refused once, never both, never lost",
    { steps: Schema.Array(Step) },
    ({ steps }) => {
      const world = played([...steps, ...everything])
      const settledSeqs = [...world.run, ...world.refused].toSorted((left, right) => left - right)

      assert.deepStrictEqual(world.queue, [])
      assert.deepStrictEqual(
        settledSeqs,
        Array.from({ length: world.pressed }, (_, seq) => seq)
      )
    }
  )

  it.prop("presses run in the order they were pressed", { steps: Schema.Array(Step) }, ({ steps }) => {
    const world = played([...steps, ...everything])

    assert.deepStrictEqual(
      world.run,
      world.run.toSorted((left, right) => left - right)
    )
  })

  it.prop(
    "a press whose state arrives within ten seconds is run, not refused",
    { steps: Schema.Array(Step) },
    ({ steps }) => {
      const quick = steps.filter((step) => step._tag !== "Waited")
      const world = played([...quick, ...everything])

      assert.deepStrictEqual(world.refused, [])
    }
  )

  it("Ctrl+A % pressed before the terminals arrive waits for them, then runs", () => {
    const early = played([
      { _tag: "Arrived", arrival: "graph" },
      { _tag: "Pressed", key: "%" }
    ])
    assert.deepStrictEqual(early.run, [])
    assert.strictEqual(waitingLine(early.queue, null), "Ctrl+A % waits for the page to load.")

    const loaded = played([
      { _tag: "Arrived", arrival: "graph" },
      { _tag: "Pressed", key: "%" },
      { _tag: "Arrived", arrival: "terminals" }
    ])
    assert.deepStrictEqual(loaded.run, [0])
  })

  it("a press still waiting after ten seconds is refused with a visible line", () => {
    const world = played([
      { _tag: "Pressed", key: "%" },
      { _tag: "Waited", seconds: 11 }
    ])

    assert.deepStrictEqual(world.refused, [0])
    assert.strictEqual(
      waitingLine(world.queue, { seq: 0, key: "%", at: start.now }),
      "Ctrl+A % waited for the page to load and was not run."
    )
  })
})
