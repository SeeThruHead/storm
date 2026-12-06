import { Effect, Function, Queue, Stream } from "effect"
import * as Cell from "./cell.ts"
import { Direct, Observe, TypeId, isReactive } from "./reactive.ts"
import type { Now, Reactive } from "./reactive.ts"
import * as Diagnostics from "./said.ts"

export const nowOf = (source: Reactive<unknown>): Now<unknown> => {
  const direct = source[Direct]
  if (direct === undefined) throw new Error(Diagnostics.text("SPAR_NO_VALUE_NOW"))

  return direct
}

const settled = (value: unknown): unknown => (isReactive(value) ? nowOf(value).read() : value)

class SwitchedNow implements Now<unknown> {
  readonly outer: Now<unknown>

  constructor(outer: Now<unknown>) {
    this.outer = outer
  }

  read(): unknown {
    return settled(this.outer.read())
  }

  watch(listener: Cell.Listener<unknown>, onError: (defect: unknown) => void): Cell.Stop {
    return this.watchFrom(this.read(), listener, onError)
  }

  watchFrom(
    first: unknown,
    listener: Cell.Listener<unknown>,
    onError: (defect: unknown) => void,
  ): Cell.Stop {
    const last = Cell.make(first)
    const inner = Cell.make<Cell.Stop>(Function.constVoid)
    const told = (value: unknown): void => {
      if (Object.is(last.read(), value)) return

      last.write(value)
      listener(value)
    }
    const followed = (value: unknown): void => {
      inner.read()()
      inner.write(isReactive(value) ? nowOf(value).watch(told, onError) : Function.constVoid)
    }

    followed(this.outer.read())

    const stop = this.outer.watch((value) => {
      followed(value)
      told(settled(value))
    }, onError)

    return () => {
      stop()
      inner.read()()
    }
  }
}

class Switched implements Reactive<unknown> {
  readonly [TypeId] = TypeId
  readonly outer: Reactive<unknown>

  constructor(outer: Reactive<unknown>) {
    this.outer = outer
  }

  get get(): Effect.Effect<unknown> {
    return Effect.sync(() => this[Direct].read())
  }

  get changes(): Stream.Stream<unknown> {
    return Stream.callback<unknown>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          Queue.offerUnsafe(queue, this[Direct].read())

          return this[Direct].watch((value) => {
            Queue.offerUnsafe(queue, value)
          }, Function.constVoid)
        }),
        (stop) => Effect.sync(stop),
      ),
    )
  }

  [Observe](
    listener: Cell.Listener<unknown>,
    onError: (defect: unknown) => void,
  ): Effect.Effect<Cell.Stop> {
    return Effect.sync(() => this[Direct].watch(listener, onError))
  }

  get [Direct](): Now<unknown> {
    return new SwitchedNow(nowOf(this.outer))
  }
}

export const switched = (outer: Reactive<unknown>): Reactive<unknown> => new Switched(outer)
