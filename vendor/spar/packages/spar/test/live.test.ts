import { describe, expect, it } from "@effect/vitest"
import { Effect, Ref, Stream, SubscriptionRef } from "effect"
import { Reactive, UiState } from "spar"
import { eventually } from "spar/testing"
import type { Kept } from "../src/internal/uiTree.ts"
import * as Trees from "../src/internal/uiTrees.ts"
import { Schema } from "effect"
import { isHandler, run, toAction } from "../src/render/internal/action.ts"
import * as Cell from "../src/render/internal/cell.ts"
import {
  act,
  argument,
  given,
  handed,
  handler,
  hole,
  now,
  valueOf,
} from "../src/render/internal/live.ts"
import { Observe, backedBy, fromCell, isReactive, typed } from "../src/render/internal/reactive.ts"

const sum = (...values: ReadonlyArray<unknown>): number =>
  values.reduce<number>((total, value) => total + Number(value), 0)

const reactive = (value: unknown): Reactive.Reactive<unknown> =>
  isReactive(value) ? value : Reactive.succeed(value)

const kept = () => {
  const tree = Trees.makeTree()

  return backedBy<string, Kept<string>>(
    tree.hold(tree.enter(tree, () => ["Here"]).place, "text", Schema.String, "a"),
  )
}

describe("what an expression in a view reads", () => {
  it("is plain where nothing it reads can change", () => {
    expect(hole([1, 2], sum)).toBe(3)
    expect(hole([], () => "none")).toBe("none")
  })

  it.effect("follows one value, and several, once for each change", () =>
    Effect.gen(function* () {
      const left = Cell.make(1)
      const right = Cell.make(10)
      const seen = Cell.make<ReadonlyArray<unknown>>([])
      const both = reactive(hole([fromCell(left), fromCell(right), 100], sum))
      const note = (value: unknown) => seen.write([...seen.read(), value])
      const stop = yield* both[Observe](note, note)

      expect(yield* both.get).toBe(111)
      left.write(2)
      right.write(20)
      right.write(20)
      expect(seen.read()).toEqual([112, 122])
      stop()
      left.write(3)
      expect(seen.read()).toEqual([112, 122])
      expect(now(both)).toBe(123)
      expect(yield* reactive(hole([fromCell(left)], (value) => `${String(value)}!`)).get).toBe("3!")
    }),
  )

  it.effect("says a change once where two of them cancel out", () =>
    Effect.gen(function* () {
      const left = Cell.make(1)
      const right = Cell.make(1)
      const seen = Cell.make<ReadonlyArray<unknown>>([])
      const isSame = reactive(
        hole([fromCell(left), fromCell(right)], (one, two) => Number(one) + Number(two) > 0),
      )

      yield* isSame[Observe](
        (value) => seen.write([...seen.read(), value]),
        () => undefined,
      )
      left.write(2)
      right.write(3)
      expect(seen.read()).toEqual([])
    }),
  )

  it.live("follows a value it cannot read at once, with one it can", () =>
    Effect.gen(function* () {
      const ref = yield* SubscriptionRef.make(1)
      const seen = Cell.make<ReadonlyArray<unknown>>([])
      const both = reactive(hole([Reactive.fromRef(ref), 5, Reactive.succeed(10)], sum))

      expect(yield* both.get).toBe(16)
      yield* Effect.forkScoped(
        Stream.runForEach(both.changes, (value) =>
          Effect.sync(() => seen.write([...seen.read(), value])),
        ),
      )
      yield* eventually(() => expect(seen.read()).toEqual([16]))
      yield* SubscriptionRef.set(ref, 2)
      yield* eventually(() => expect(seen.read()).toEqual([16, 17]))
      expect(() => now(both)).toThrow("SPAR_NO_VALUE_NOW")
      expect(() => now(Reactive.fromRef(ref))).toThrow("SPAR_NO_VALUE_NOW")
    }),
  )

  it.live("is watched where it cannot be read at once", () =>
    Effect.gen(function* () {
      const ref = yield* SubscriptionRef.make(1)
      const seen = Cell.make<ReadonlyArray<unknown>>([])
      const both = reactive(hole([Reactive.fromRef(ref), fromCell(Cell.make(10))], sum))
      const stop = yield* both[Observe](
        (value) => seen.write([...seen.read(), value]),
        () => undefined,
      )

      yield* SubscriptionRef.set(ref, 2)
      yield* eventually(() => expect(seen.read()).toEqual([12]))
      stop()
      yield* SubscriptionRef.set(ref, 3)
      yield* Effect.sleep("5 millis")
      expect(seen.read()).toEqual([12])
    }),
  )

  it.effect("reads the value of a handle, and refuses one where either could be meant", () =>
    Effect.gen(function* () {
      const state = kept()
      const seen = reactive(valueOf(state))

      expect(seen).not.toBe(state)
      expect(yield* seen.get).toBe("a")
      expect(valueOf(1)).toBe(1)
      expect(valueOf(seen)).toBe(seen)
      expect(now(valueOf(state))).toBe("a")
      expect(argument(1)).toBe(1)
      expect(argument(seen)).toBe(seen)
      expect(() => argument(state)).toThrow("SPAR_HANDLE_IN_A_CALL")
      expect(yield* UiState.value(state).get).toBe("a")
    }),
  )

  it.effect("gives a component an action as it is, and the present one of what changes", () =>
    Effect.gen(function* () {
      const ran = yield* Ref.make<ReadonlyArray<string>>([])
      const note = (text: string) => Ref.update(ran, (all) => [...all, text])
      const which = Cell.make("a")
      const cell = fromCell(which)
      const read = () => now(cell)
      const one = note("one")
      const effect = act([cell], () => note(String(read())))
      const called = act(
        [cell],
        () => (told: unknown) => note(`${String(told === event)} ${String(read())}`),
      )
      const later = act([Reactive.fromRef(yield* SubscriptionRef.make(1))], () => note("later"))
      const event = new Event("click")

      expect(act([1], () => one)).toBe(one)
      expect(act([], () => [one])).toEqual([one])
      expect(act([kept()], () => one)).toBe(one)
      expect(Effect.isEffect(effect)).toBe(true)
      yield* run(effect)
      which.write("b")
      yield* run([effect, [one]])
      yield* run(toAction(called, event))
      expect(typeof called).toBe("function")
      expect(typeof later).toBe("function")
      yield* run(toAction(later, event))
      expect(yield* Ref.get(ran)).toEqual(["a", "b", "one", "true b", "later"])
    }),
  )

  it.effect("runs the present one of an action that is given as a Reactive", () =>
    Effect.gen(function* () {
      const ran = yield* Ref.make<ReadonlyArray<string>>([])
      const note = (text: string) => Ref.update(ran, (all) => [...all, text])
      const which = Cell.make<unknown>(note("a"))
      const event = new Event("click")

      expect(isHandler(fromCell(which))).toBe(true)
      expect(isHandler(Reactive.fromRef(yield* SubscriptionRef.make(1)))).toBe(false)
      yield* run(toAction(fromCell(which), event))
      which.write(() => note("b"))
      yield* run(toAction(fromCell(which), event))
      expect(yield* Ref.get(ran)).toEqual(["a", "b"])
    }),
  )

  it("refuses an expression that follows a change and gives what would not be followed", () => {
    const cell = fromCell(Cell.make(1))

    expect(() => now(hole([cell], () => cell))).toThrow("SPAR_REACTIVE_IN_A_HOLE")
    expect(() => now(hole([cell, cell], () => kept()))).toThrow("SPAR_REACTIVE_IN_A_HOLE")
    expect(hole([1], () => cell)).toBe(cell)
  })

  it("leaves UI state and a form's value as the handles they are", () => {
    const state = kept()
    const field = typed(Reactive.succeed("a"))

    expect(hole([state], (value) => value === state)).toBe(true)
    expect(hole([field], (value) => value === field)).toBe(true)
    expect(now(state)).toBe(state)
    expect(given(Object, state)).toBe(state)
  })

  it.effect("is handed over as a Reactive, whatever it was", () =>
    Effect.gen(function* () {
      const value = Reactive.succeed(1)

      expect(handed(value)).toBe(value)
      expect(yield* handed(2).get).toBe(2)
    }),
  )

  it("is used as the handler, or called with the event where it is a function", () => {
    const event = new Event("click")

    expect(handler(() => "action")(event)).toBe("action")
    expect(handler(() => (came: Event) => came)(event)).toBe(event)
  })
})
