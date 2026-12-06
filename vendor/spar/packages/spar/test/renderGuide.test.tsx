import { describe, expect, it } from "@effect/vitest"
import { screen } from "@testing-library/dom"
import { Effect, Layer, SubscriptionRef } from "effect"
import { AtomRegistry } from "effect/reactivity"
import { Reactive, View } from "spar/render"
import * as Testing from "spar/testing"
import {
  AtomCounter,
  Counts,
  FetchedOrOffline,
  Fruit,
  Names,
  Offline,
  Page,
  Polled,
  ReducerCounter,
  RefCounter,
  Search,
  TwoPages,
  Weather,
  program,
} from "./renderGuide.tsx"

const shown = (expected: ReadonlyArray<string>) =>
  Testing.eventually(() =>
    expect(screen.queryAllByRole("status").map((node) => node.textContent)).toEqual(expected),
  )

const countsTo2 = Effect.gen(function* () {
  yield* shown(["0"])
  yield* Testing.click("button", "Add 1")
  yield* Testing.click("button", "Add 1")
  yield* shown(["2"])
})

const weather = (now: Effect.Effect<number, Offline>) => Layer.succeed(Weather, { now })

describe("the render core guide's examples", () => {
  it.live("a ref", () => Effect.andThen(Testing.mount(RefCounter), countsTo2).pipe(Effect.scoped))

  it.live("props, and a component written twice", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Fruit)
      yield* shown(["1", "5"])
      yield* Testing.click("button", "Add to pears")
      yield* shown(["1", "6"])
    }).pipe(Effect.scoped),
  )

  it.live("a reducer", () =>
    Effect.gen(function* () {
      yield* Testing.mount(ReducerCounter)
      yield* countsTo2
      yield* Testing.click("button", "Reset")
      yield* shown(["0"])
    }).pipe(Effect.scoped),
  )

  it.live("an atom", () =>
    Effect.andThen(Testing.mount(AtomCounter), countsTo2).pipe(
      Effect.scoped,
      Effect.provide(AtomRegistry.layer),
    ),
  )

  it.live("a store you bring", () =>
    Effect.andThen(Testing.mount(Page), countsTo2).pipe(
      Effect.scoped,
      Effect.provide(Counts.layer),
    ),
  )

  it.live("a store for a part of the page", () =>
    Effect.gen(function* () {
      yield* Testing.mount(TwoPages)
      yield* shown(["0", "0"])
      yield* Effect.sync(() => screen.getAllByRole("button")[0]?.click())
      yield* shown(["1", "0"])
    }).pipe(Effect.scoped),
  )

  it.live("a fetch that fails", () =>
    Effect.gen(function* () {
      yield* Testing.mount(FetchedOrOffline)
      yield* Testing.findText("You are offline")
    }).pipe(Effect.scoped, Effect.provide(weather(Effect.fail(new Offline())))),
  )

  it.live("polling", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Polled)
      yield* shown(["21 degrees"])
    }).pipe(Effect.scoped, Effect.provide(weather(Effect.succeed(21)))),
  )

  it.live("typing", () =>
    Effect.gen(function* () {
      yield* Testing.mount(
        View.mapProps(() => ({ find: (text: string) => Effect.succeed(`${text}!`) }))(Search),
      )
      yield* Testing.fill("textbox", "Place", "Oslo")
      yield* shown(["Oslo!"])
    }).pipe(Effect.scoped),
  )

  it.live("a list", () =>
    Effect.gen(function* () {
      const names = yield* SubscriptionRef.make<ReadonlyArray<string>>(["a", "b"])

      yield* Testing.mount(View.mapProps(() => ({ names: Reactive.fromRef(names) }))(Names))
      yield* SubscriptionRef.set(names, ["b", "c"])
      yield* Testing.eventually(() =>
        expect(screen.getAllByRole("listitem").map((node) => node.textContent)).toEqual(["b", "c"]),
      )
    }).pipe(Effect.scoped),
  )

  it.live("mounting it", () =>
    Effect.gen(function* () {
      const target = yield* Effect.acquireRelease(
        Effect.sync(() => document.body.appendChild(document.createElement("div"))),
        (node) => Effect.sync(() => node.remove()),
      )

      yield* Effect.forkScoped(program(target), { startImmediately: true })
      yield* countsTo2
    }).pipe(Effect.scoped),
  )
})
