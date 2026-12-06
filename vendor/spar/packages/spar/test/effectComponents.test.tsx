import { describe, expect, expectTypeOf, it } from "@effect/vitest"
import { screen } from "@testing-library/dom"
import { Context, Effect, Layer, Schema, SubscriptionRef, pipe } from "effect"
import { Atom, AtomRegistry } from "effect/reactivity"
import { Reactive, UiState, View } from "spar"
import type { Element } from "spar"
import * as Testing from "spar/testing"
import * as Trees from "../src/internal/uiTrees.ts"

class Prices extends Context.Service<Prices, { readonly of: (item: string) => number }>()(
  "test/effectComponents/Prices",
) {}

const prices = (amount: number) => Layer.succeed(Prices, { of: () => amount })

const CounterView = (props: {
  readonly label: string
  readonly count: Reactive.Reactive<number>
  readonly onAdd: Effect.Effect<void>
}) => (
  <section aria-label={props.label}>
    <output>{props.count}</output>
    <button onClick={props.onAdd}>Add to {props.label}</button>
  </section>
)

const Counter = Effect.fn("Counter")(function* (props: { readonly label: string }) {
  const count = yield* SubscriptionRef.make(0)

  return {
    label: props.label,
    count: Reactive.fromRef(count),
    onAdd: SubscriptionRef.update(count, (n) => n + 1),
  }
}, Effect.map(CounterView))

const Price = Effect.fn("Price")(
  function* (props: { readonly item: string }) {
    return (yield* Prices).of(props.item)
  },
  Effect.map((amount) => <output>{amount}</output>),
)

const Page = Effect.fn("Page")(() =>
  Effect.sync(() => (
    <main>
      <Counter label="apples" />
      <Counter label="pears" />
    </main>
  )),
)

const Cheaper = (props: { readonly item: string }) => Effect.provide(Price(props), prices(1))

const Shop = Effect.fn("Shop")(() =>
  Effect.map(Prices, () => (
    <main>
      <Price item="tea" />
      <Cheaper item="tea" />
    </main>
  )),
)

const Wrapper = () => (
  <main>
    <Price item="tea" />
  </main>
)

const Opened = Effect.fn("Opened")(
  function* () {
    return { open: yield* UiState.make("open", Schema.String, "open") }
  },
  Effect.map((props) => <output>{props.open}</output>),
)

const Mixed = Effect.fn("Mixed")(() =>
  Effect.sync(() => (
    <div>
      <Opened />
      <Wrapper />
    </div>
  )),
)

const inside = (amount: number) => (component: Effect.Effect<Element, never, Prices>) =>
  Effect.provide(component, prices(amount))

const Nested = Effect.fn("Nested")(() =>
  inside(7)(
    Effect.map(Prices, () => (
      <main>
        <Price item="tea" />
      </main>
    )),
  ),
)

const Row = Effect.fn("Row")((props: { readonly id: string }) =>
  Effect.sync(() => (
    <li>
      {props.id} <Price item={props.id} />
    </li>
  )),
)

const Listed = Effect.fn("Listed")(
  function* () {
    const rows = yield* Reactive.mapBy(
      (id: string) => id,
      Row,
      (_, id) => ({ id }),
    )(Reactive.succeed(["a", "b"]))

    return rows
  },
  Effect.map((rows) => <ul>{rows}</ul>),
)

const DrawnRow = ({ id }: { readonly id: string }) => (
  <li>
    {id} <Price item={id} />
  </li>
)

const Growing = Effect.fn("Growing")(
  function* () {
    const ids = yield* SubscriptionRef.make<ReadonlyArray<string>>(["a"])
    const rows = yield* Reactive.mapBy(
      (id: string) => id,
      DrawnRow,
      (_, id) => ({ id }),
    )(Reactive.fromRef(ids))

    return { rows, onMore: SubscriptionRef.set(ids, ["a", "b"]) }
  },
  Effect.map((props) => (
    <div>
      <ul>{props.rows}</ul>
      <button onClick={props.onMore}>More</button>
    </div>
  )),
)

const Opening = Effect.fn("Opening")(
  function* () {
    return yield* UiState.make("open", Schema.Boolean, false)
  },
  Effect.map((open) => <output>{Reactive.map(open, String)}</output>),
)

const Pair = Effect.fn("Pair")(() =>
  Effect.sync(() => (
    <main>
      <Opening />
      <Opening />
    </main>
  )),
)

const doubled = Atom.make(2)

const Doubled = Effect.fn("Doubled")(
  function* () {
    const registry = yield* AtomRegistry.AtomRegistry

    return {
      value: yield* Reactive.fromAtom(doubled),
      onDouble: Effect.sync(() => registry.set(doubled, registry.get(doubled) * 2)),
    }
  },
  Effect.map((props) => (
    <div>
      <output>{props.value}</output>
      <button onClick={props.onDouble}>Double</button>
    </div>
  )),
)

const Nameless = Effect.fn("Nameless")(() =>
  Effect.map(Prices, (all) => <output>{all.of("tea")}</output>),
)

const Wrapped = pipe(
  Nameless,
  View.mapProps(() => ({})),
)

const shown = (expected: ReadonlyArray<string>) =>
  Testing.eventually(() =>
    expect(screen.getAllByRole("status").map((node) => node.textContent)).toEqual(expected),
  )

describe("a component that is an Effect returning its view", () => {
  it.live("is written as a tag, with a state of its own for each place it is written", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Page)
      yield* shown(["0", "0"])
      yield* Testing.click("button", "Add to pears")
      yield* shown(["0", "1"])
    }).pipe(Effect.scoped),
  )

  it.live("finds the services of the Effect whose view it is written in", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Shop)
      yield* shown(["5", "1"])
    }).pipe(Effect.scoped, Effect.provide(prices(5))),
  )

  it.live("prefers the services given nearest to it over those of the whole app", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Nested)
      yield* shown(["7"])
    }).pipe(Effect.scoped, Effect.provide(prices(5))),
  )

  it.live("is written in a plain view, and drawn by its rows", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Wrapper)
      yield* shown(["5"])
    }).pipe(Effect.scoped, Effect.provide(prices(5))),
  )

  it.live("has other components written in its view", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Mixed)
      yield* shown(["open", "5"])
    }).pipe(Effect.scoped, Effect.provide(prices(5))),
  )

  it.live("is a row of a list", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Listed)
      yield* shown(["5", "5"])
    }).pipe(Effect.scoped, Effect.provide(prices(5))),
  )

  it.live("is written in a row that is only a view, also one added by a later click", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Growing)
      yield* shown(["5"])
      yield* Testing.click("button", "More")
      yield* shown(["5", "5"])
    }).pipe(Effect.scoped, Effect.provide(prices(5))),
  )

  it.live("keeps UI state under a place of its own", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Pair)
      yield* shown(["false", "false"])

      const tree = yield* Trees.snapshot

      expect(tree.map((piece) => piece.path.join(" / "))).toEqual([
        "Pair / Opening",
        "Pair / Opening#2",
      ])
    }).pipe(Effect.scoped, Effect.provide(Layer.sync(Trees.Tree, Trees.makeTree))),
  )

  it.live("reads an atom, and follows it", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Doubled)
      yield* shown(["2"])
      yield* Testing.click("button", "Double")
      yield* shown(["4"])
    }).pipe(Effect.scoped, Effect.provide(AtomRegistry.layer)),
  )

  it("has its needs in its type", () => {
    expectTypeOf(Price).toEqualTypeOf<
      (props: { readonly item: string }) => Effect.Effect<Element, never, Prices>
    >()
  })

  it("cannot be written as a tag where nothing is running", () => {
    expect(() => <Page />).toThrow("SPAR_COMPONENT_OUTSIDE_A_VIEW")
  })

  it.live("takes a wrapper, which names it for what it reports", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Wrapped)
      yield* shown(["5"])

      expect(Wrapped.part.name).toBe("Nameless")
    }).pipe(Effect.scoped, Effect.provide(prices(5))),
  )
})
