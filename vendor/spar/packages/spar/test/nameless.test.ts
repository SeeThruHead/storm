import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Renderer, Server } from "spar"
import { atOf, nameOf } from "../src/render/internal/component.ts"
import { nameless } from "../src/transform/nameless.ts"
import { check, checkNames } from "../src/transform/check.ts"

const refused = (source: string) => nameless("a.tsx", source).map((at) => source.slice(at, at + 8))

const allowed = (source: string) => expect(refused(source)).toEqual([])

describe("a component that could not be named", () => {
  it("is refused when an Effect ends in JSX and does not name itself", () => {
    expect(refused("const A = () => Effect.sync(() => <main />)")).toEqual(["<main />"])
    expect(refused("const A = Effect.gen(function* () { return <main /> })")).toEqual(["<main />"])
    expect(refused("const A = Effect.map(loaded, () => <></>)")).toEqual(["<></>)"])
    expect(refused("const A = Effect.fn(function* () { return <main /> })")).toEqual(["<main />"])
    expect(refused("const A = Effect.fnUntraced(function* () { return <main /> })")).toEqual([
      "<main />",
    ])
  })

  it("is refused when the name is not a component's", () => {
    expect(refused('const A = Effect.fn("a")(function* () { return <main /> })')).toHaveLength(1)
    expect(refused('const A = Effect.fn("A.b")(function* () { return <main /> })')).toHaveLength(1)
    expect(refused("const A = Effect.fn(name)(function* () { return <main /> })")).toHaveLength(1)
    expect(refused('const A = Other.fn("A")(() => Effect.sync(() => <main />))')).toHaveLength(1)
    expect(refused('const A = Effect.fn("bA")(function* () { return <main /> })')).toHaveLength(1)
    expect(refused('const A = Effect.fn(a, "A")(function* () { return <main /> })')).toHaveLength(1)
    expect(refused("const A = Effect.fn()(function* () { return <main /> })")).toHaveLength(1)
    expect(refused('const A = fn("A")(() => Effect.sync(() => <main />))')).toHaveLength(1)
    expect(refused('const A = Effect.gen("A")(() => <main />)')).toHaveLength(1)
    expect(refused('const A = wrap(Effect)("A")(() => <main />)')).toEqual([])
  })

  it("is refused when the view is written elsewhere", () => {
    expect(refused("const A = Effect.map(loaded, CartView)")).toEqual(["Effect.m"])
    expect(refused('import { Cart } from "./Cart.tsx"\nEffect.map(loaded, Cart)')).toEqual([
      "Effect.m",
    ])
    allowed('import { Cart } from "./Cart.ts"\nEffect.map(loaded, Cart)')
    allowed('import { cart } from "./cart.tsx"\nEffect.map(loaded, cart)')
    expect(refused("Effect.map(CartView)")).toHaveLength(1)
    allowed('import cart, { Item as item } from "./Cart.tsx"\nEffect.map(loaded, Item)')
    allowed('import { aCart } from "./Cart.tsx"\nEffect.map(loaded, aCart)')
    allowed("Effect.map(CartView, loaded)")
    allowed("Effect.map(loaded, CartViews)")
    allowed("Effect.map(loaded, aCartView)")
    allowed('Effect.map(loaded, "CartView")')
    allowed("Effect.map()")
    allowed("Effect.map(loaded, cartView)")
    allowed("Effect.flatMap(loaded, CartView)")
    allowed("Other.map(loaded, CartView)")
  })

  it("is refused as a view given with no name to what mounts it", () => {
    expect(refused("View.recover(() => <p />)")).toEqual(["() => <p"])
    expect(refused("App.mount(() => <></>, options)")).toEqual(["() => <>"])
    expect(refused("Testing.mount(() => <p />)")).toHaveLength(1)
    expect(refused("Router.make(() => <p />)")).toHaveLength(1)
    expect(refused("Server.render(() => <p />)")).toHaveLength(1)
    expect(nameless("/app/node_modules/kit/a.tsx", "View.recover(() => <p />)")).toEqual([])
    expect(refused("View.recover(() => { log(); return <p /> })")).toEqual(["() => { "])
    expect(refused("View.recover(function () { return <p /> })")).toEqual(["function"])
    allowed("View.recover(() => { log(); return other })")
    allowed("View.recover(function Failed() { return <p /> })")
    allowed("View.recover(() => { <p /> })")
    allowed("recover(() => <p />)")
    allowed("View.recover(Failed)")
    allowed("View.mapProps(() => ({}))")
    allowed("other.mount(() => <p />)")
  })

  it("is accepted when Effect.fn names it, however it is wrapped", () => {
    allowed('const A = Effect.fn("A")(function* () { return {} }, Effect.map(() => <main />))')
    allowed('const A = Effect.fn("A")(function* () { return {} }, Effect.map(AView))')
    allowed('const A = pipe(Effect.fn("A")(function* () { return <p /> }), View.portal)')
    allowed('const A = Effect.fn("A", { kind: "client" })(() => Effect.sync(() => <p />))')
    allowed("const A = () => <main />")
    expect(refused("other(Effect.map(x, () => <p />))")).toEqual(["<p />))"])
  })

  it("is not a view declared inside an Effect, which its constant names", () => {
    allowed("Effect.gen(function* () { const Row = () => <p />; return Row })")
    expect(refused("Effect.gen(function* () { const a = 1; return <p>{a}</p> })")).toHaveLength(1)
    expect(refused("const A = Effect.gen(function* () { return <p /> })")).toHaveLength(1)
  })

  it("is not what an Effect hands on as one of several values", () => {
    expect(refused("Effect.sync(() => ({ icon: Effect.sync(() => <p />) }))")).toHaveLength(1)
    allowed("const parts = Effect.sync(() => ({ icon: <p /> }))")
    allowed("Effect.gen(function* () { expect(() => <p />).toThrow() })")
    expect(
      refused("Effect.gen(function* () { return yield* Effect.sync(() => <p />) })"),
    ).toHaveLength(1)
  })

  it("is said once, with its code and where it is", () => {
    const source = "const A = () =>\n  Effect.sync(() => <main />)"

    expect(checkNames("a.ts", "const A = Effect.map(loaded, CartView)")).toMatchObject([
      { code: "SPAR_COMPONENT_WITHOUT_A_NAME", line: 1, column: 11 },
    ])
    expect(check("a.tsx", source)).toMatchObject([
      { rule: "component-without-a-name", file: "a.tsx", line: 2, column: 21 },
    ])
    expect(check("a.tsx", "const A = () => Effect.succeed(<main />)")).toMatchObject([
      { rule: "jsx-inside-its-effect" },
    ])
  })

  it("does not mount when a build could not see it", () => {
    expect(() => nameOf({ name: "" })).toThrow("SPAR_COMPONENT_WITHOUT_A_NAME")
    expect(nameOf({ name: "Cart" })).toBe("Cart")
    expect(atOf({ name: "Cart" })).toBe("")
  })

  it.live("dies with its code as a whole page", () =>
    Effect.gen(function* () {
      const [page] = [() => Effect.die("never drawn")]
      const exit = yield* Effect.exit(Server.render(page, { layer: Renderer.html }))

      expect(String(exit)).toContain("SPAR_COMPONENT_WITHOUT_A_NAME")
    }),
  )
})
