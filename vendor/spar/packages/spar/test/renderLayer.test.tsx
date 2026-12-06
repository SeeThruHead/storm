import { describe, expect, it } from "@effect/vitest"
import { screen } from "@testing-library/dom"
import { Context, Effect, Layer, Ref, SubscriptionRef } from "effect"
import { Reactive, View, mount } from "spar/render"
import * as Testing from "spar/testing"

class Counts extends Context.Service<
  Counts,
  { readonly count: SubscriptionRef.SubscriptionRef<number>; readonly add: Effect.Effect<void> }
>()("test/renderLayer/Counts") {
  static readonly layer = Layer.effect(
    Counts,
    Effect.gen(function* () {
      const count = yield* SubscriptionRef.make(0)

      return Counts.of({ count, add: SubscriptionRef.update(count, (n) => n + 1) })
    }),
  )
}

const Total = Effect.fn("Total")(() =>
  Effect.map(Counts, (counts) => <output>{Reactive.fromRef(counts.count)}</output>),
)

const Add = Effect.fn("Add")(() =>
  Effect.map(Counts, (counts) => <button onClick={counts.add}>Add 1</button>),
)

const Page = Effect.fn("Page")(() =>
  Effect.sync(() => (
    <main>
      <Total />
      <Add />
    </main>
  )),
)

const OwnCounts = View.provide(Counts.layer)(Page)

const Both = Effect.fn("Both")(() =>
  Effect.sync(() => (
    <div>
      <Page />
      <OwnCounts />
    </div>
  )),
)

const mounted = Effect.fnUntraced(function* (component: typeof Page) {
  const target = yield* Effect.acquireRelease(
    Effect.sync(() => document.body.appendChild(document.createElement("div"))),
    (node) => Effect.sync(() => node.remove()),
  )

  return yield* Effect.forkScoped(mount(component, { target, layer: Counts.layer }), {
    startImmediately: true,
  })
})

const shown = (expected: ReadonlyArray<string>) =>
  Testing.eventually(() =>
    expect(screen.queryAllByRole("status").map((node) => node.textContent)).toEqual(expected),
  )

const openUntilDone = (open: Ref.Ref<boolean>) =>
  Layer.effectDiscard(Effect.acquireRelease(Effect.void, () => Ref.set(open, false)))

describe("the render core alone", () => {
  it.live("mounts a component that is an Effect, with services of your own", () =>
    Effect.gen(function* () {
      yield* mounted(Page)
      yield* shown(["0"])
      yield* Testing.click("button", "Add 1")
      yield* shown(["1"])
    }).pipe(Effect.scoped),
  )

  it.live("clears the page when its scope closes", () =>
    Effect.gen(function* () {
      yield* Effect.scoped(Effect.andThen(mounted(Page), shown(["0"])))
      yield* shown([])
    }),
  )

  it.live("gives a part of the page services of its own with View.provide", () =>
    Effect.gen(function* () {
      yield* mounted(Both)
      yield* shown(["0", "0"])
      yield* Effect.sync(() => screen.getAllByRole("button")[1]?.click())
      yield* shown(["0", "1"])
    }).pipe(Effect.scoped),
  )

  it.live("keeps what View.provide gives open for as long as the component is mounted", () =>
    Effect.gen(function* () {
      const open = yield* Ref.make(true)
      const Held = View.provide(openUntilDone(open))(Page)

      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* Testing.mount(Held)
          yield* shown(["0"])
          expect(yield* Ref.get(open)).toBe(true)
        }),
      )

      expect(yield* Ref.get(open)).toBe(false)
    }).pipe(Effect.provide(Counts.layer)),
  )
})
