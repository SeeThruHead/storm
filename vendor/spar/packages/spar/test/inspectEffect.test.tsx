import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema, pipe } from "effect"
import { Component, Props, Reactive, UiState, View } from "spar"
import type { Reactive as Live } from "spar"
import * as Devtools from "spar/devtools"
import * as Testing from "spar/testing"
import { Inspecting, inspecting } from "../src/render/internal/inspect.ts"
import * as Shown from "../src/render/internal/props.ts"

const Typed = Effect.fn("Typed")(
  function* (props: {
    readonly at: number
    readonly item: Live.Reactive<string>
    readonly onPick: Effect.Effect<void>
  }) {
    return yield* Effect.succeed(props)
  },
  Effect.map(({ item, onPick }) => <button onClick={onPick}>{item}</button>),
  Props.of({
    at: Schema.FiniteFromString,
    item: Props.Reactive(Schema.String),
    onPick: Props.Action,
  }),
  Component.using(["Clock"]),
)

const Untyped = Effect.fn("Untyped")(
  (props: {
    readonly label: string
    readonly sizes: ReadonlyArray<number>
    readonly onPick: Effect.Effect<void>
  }) => Effect.succeed(props),
  Effect.map(({ label }) => <p>{label}</p>),
)

const Building = Effect.fn("Building")(
  function* (_props: { readonly label: string }) {
    const text = yield* UiState.make("text", Schema.String, "now")

    return { text, label: "built", onPick: Effect.void }
  },
  Effect.map(Component.seeing(({ text }) => <i>{text}</i>)),
)

const Plain = ({ text }: { readonly text: string }) => <b>{text}</b>

const Priced = Props.view({ price: Schema.FiniteFromString, onBuy: Props.Action })(
  ({ price, onBuy }) => <button onClick={onBuy}>{price}</button>,
)

class Lost extends Schema.TaggedError<Lost, { readonly brand: unique symbol }>()("Lost", {}) {}

const Gone = () => <p>gone</p>

const Ended = Effect.fn("Ended")(
  function* () {
    return yield* Effect.succeed({ price: 5, onBuy: Effect.void })
  },
  Effect.map(Priced),
  Component.using(["Clock"]),
)

const Tagged = pipe(Ended, View.recover(Lost, Gone))

const item = Reactive.succeed("rope")

const Page = Effect.fn("Page")(() =>
  Effect.sync(() => (
    <main>
      <Typed at={5} item={item} onPick={Effect.void} />
      <Untyped label="knot" sizes={[1, 2]} onPick={Effect.void} />
      <>
        <Plain text="plain" />
        <Building label="given" />
        <Priced price={7} onBuy={Effect.void} />
        {Priced({ price: 8, onBuy: Effect.void })}
      </>
    </main>
  )),
)

const inspected = <A, E, R>(use: (inspector: Inspecting) => Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      const inspector = new Inspecting()

      inspecting.write(Option.some(inspector))

      return inspector
    }),
    use,
    () => Effect.sync(() => inspecting.write(Option.none())),
  )

const seenAs = (inspector: Inspecting, name: string) =>
  [...inspector.seen.values()].filter((seen) => seen.name === name)

describe("what the inspector knows about an Effect component", () => {
  it.live("its props by their Schemas where it declares them, and its services", () =>
    inspected(() =>
      Effect.gen(function* () {
        yield* Testing.mount(Page)
        yield* Testing.find("button", "rope")

        const typed = Devtools.components([]).find(({ name }) => name === "Typed")

        expect(typed).toMatchObject({
          props: { at: "5", onPick: "action" },
          services: ["Clock"],
        })
      }),
    ),
  )

  it.live("what encodes as plain JSON where it declares none", () =>
    inspected(() =>
      Effect.gen(function* () {
        yield* Testing.mount(Page)
        yield* Testing.find("button", "rope")

        const untyped = Devtools.components([]).find(({ name }) => name === "Untyped")

        expect(untyped).toMatchObject({ props: { label: "knot", sizes: [1, 2] }, services: [] })
        expect(Object.keys(untyped?.props ?? {})).toEqual(["label", "sizes"])
      }),
    ),
  )

  it.live("what its view was given, with a reactive's value now, and its own props first", () =>
    inspected(() =>
      Effect.gen(function* () {
        yield* Testing.mount(Page)
        yield* Testing.find("button", "rope")

        const building = Devtools.components([]).find(({ name }) => name === "Building")

        expect(building?.props).toEqual({ text: "now", label: "given" })
      }),
    ),
  )

  it.live("its place, its services and its recoveries on the view it ends in", () =>
    inspected(
      Effect.fnUntraced(function* (inspector) {
        yield* Testing.mount(Tagged)
        yield* Testing.find("button", "5")

        const [priced] = seenAs(inspector, "Priced")

        expect(seenAs(inspector, "Ended")).toEqual([])
        expect(priced?.placed).toEqual(Option.some({ path: ["Ended"], services: ["Clock"] }))
        expect(priced?.recovers).toEqual(["Lost is shown by Gone"])
        expect(Devtools.components([])).toMatchObject([
          { name: "Priced", place: "Ended", props: { price: "5" }, services: ["Clock"] },
        ])
      }),
    ),
  )

  it.live("a plain view once, and not the fragment around it", () =>
    inspected(
      Effect.fnUntraced(function* (inspector) {
        yield* Testing.mount(Page)
        yield* Testing.find("button", "rope")

        expect(seenAs(inspector, "Plain").map(({ props }) => props)).toEqual([{ text: "plain" }])
        expect(seenAs(inspector, "Fragment")).toEqual([])
      }),
    ),
  )

  it.live("a plain view with its Schemas, once, as a tag and as a call", () =>
    inspected(
      Effect.fnUntraced(function* (inspector) {
        yield* Testing.mount(Page)
        yield* Testing.find("button", "rope")

        expect(
          seenAs(inspector, "Priced").map(({ fields, props }) => Shown.allShown(fields, props)),
        ).toEqual([
          { price: "7", onBuy: "action" },
          { price: "8", onBuy: "action" },
        ])
      }),
    ),
  )

  it.live("draws the same when nothing inspects it", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Page)
      yield* Testing.find("button", "rope")
      expect(Devtools.components([])).toEqual([])
    }),
  )
})
