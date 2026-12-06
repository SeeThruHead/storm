import { describe, expect, it } from "@effect/vitest"
import { screen } from "@testing-library/dom"
import { Effect, Schema } from "effect"
import { Store } from "spar"
import * as Testing from "spar/testing"

const Cart = Schema.Struct({ count: Schema.Int })

type Cart = typeof Cart.Type

export class CartStore extends Store.Tag<CartStore>()("beside/Cart", {
  state: Cart,
  initialState: { count: 0 },
  actions: {
    itemAdded: Store.action(Schema.Void, (cart: Cart): Cart => ({ count: cart.count + 1 })),
  },
  selectors: { count: Store.selector(Schema.Int, (cart: Cart) => cart.count) },
}) {}

const CartCount = Effect.fn("CartCount")(
  function* () {
    const cart = yield* CartStore

    return { count: cart.select.count }
  },
  Effect.map((props) => <output>{props.count} in cart</output>),
)

const AddToCart = Effect.fn("AddToCart")(
  function* () {
    const cart = yield* CartStore

    return { onAdd: cart.commands.itemAdded() }
  },
  Effect.map((props) => <button onClick={props.onAdd}>Add to cart</button>),
)

export const Shop = () => (
  <main>
    <CartCount />
    <article>
      <h3>Notebook</h3>
      <AddToCart />
    </article>
  </main>
)

const OwnCart = CartStore.with(Shop)

const TwoShops = () => (
  <div>
    <OwnCart />
    <OwnCart />
  </div>
)

const ShopAndOwn = () => (
  <div>
    <Shop />
    <OwnCart />
  </div>
)

const addsOnlyToFirst = Effect.gen(function* () {
  yield* Testing.eventually(() => expect(screen.getAllByRole("button")).toHaveLength(2))
  yield* Effect.sync(() => screen.getAllByRole("button", { name: "Add to cart" })[0]?.click())
  yield* Testing.eventually(() =>
    expect(screen.getAllByRole("status").map((shown) => shown.textContent)).toEqual([
      "1 in cart",
      "0 in cart",
    ]),
  )
})

describe("the shared cart on the page beside Effect UI", () => {
  it.live("counts an item that AddToCart adds", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Shop)
      yield* Testing.findText("0 in cart")
      yield* Testing.click("button", "Add to cart")
      yield* Testing.findText("1 in cart")
    }).pipe(Effect.provide(CartStore.layer)),
  )

  it.live("gives each shop its own cart when the store is scoped to it", () =>
    Effect.andThen(Testing.mount(TwoShops), addsOnlyToFirst),
  )

  it.live("keeps a scoped cart apart from the one the whole app is given", () =>
    Effect.andThen(Testing.mount(ShopAndOwn), addsOnlyToFirst).pipe(
      Effect.provide(CartStore.layer),
    ),
  )
})
