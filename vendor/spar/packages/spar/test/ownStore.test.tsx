import { describe, expect, it } from "@effect/vitest"
import { screen } from "@testing-library/dom"
import { Context, Effect, Layer, Option, Ref } from "effect"
import { Reactive, Timeline, View, mount } from "spar/render"
import * as Cell from "spar/render/build/cell"
import { ViewScope, pathOf } from "spar/render/build/place"
import { fromCell } from "spar/render/build/reactive"
import * as Testing from "spar/testing"

type Tally = {
  readonly count: Reactive.Reactive<number>
  readonly added: Effect.Effect<void>
}

class Tallies extends Context.Service<Tallies, Tally>()("test/ownStore/Tallies") {
  static readonly layer = Layer.sync(Tallies, () => {
    const count = Cell.make(0)

    return Tallies.of({
      count: fromCell(count),
      added: Effect.andThen(
        Effect.sync(() => count.write(count.read() + 1)),
        Timeline.note("command", "added", () => count.read()),
      ),
    })
  })
}

const Page = Effect.fn("Page")(() =>
  Effect.map(Effect.all([Tallies, ViewScope]), ([tallies, place]) => (
    <main>
      <h1>{pathOf(place).join(" / ")}</h1>
      <output>{tallies.count}</output>
      <button onClick={tallies.added}>Add 1</button>
    </main>
  )),
)

const Own = View.provide(Tallies.layer)(Page)

describe("a store of your own, on the render core's public API only", () => {
  it.live("is read by a view, changes on a click, and reports what it did", () =>
    Effect.gen(function* () {
      const noted = yield* Ref.make<ReadonlyArray<string>>([])
      const target = yield* Effect.acquireRelease(
        Effect.sync(() => document.body.appendChild(document.createElement("div"))),
        (node) => Effect.sync(() => node.remove()),
      )

      yield* mount(Own, { target, layer: Layer.empty }).pipe(
        Effect.provideService(
          Timeline.Recorder,
          Option.some(({ kind, name }) => Ref.update(noted, (all) => [...all, `${kind} ${name}`])),
        ),
        Effect.provideService(View.SlowAfter, Number.POSITIVE_INFINITY),
        Effect.forkScoped({ startImmediately: true }),
      )
      yield* Testing.find("heading", "Page")
      yield* Testing.click("button", "Add 1")
      yield* Testing.eventually(() => expect(screen.getByRole("status").textContent).toBe("1"))

      expect(yield* Ref.get(noted)).toEqual(["command added"])
    }).pipe(Effect.scoped),
  )
})
