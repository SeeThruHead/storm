import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { builtins } from "../builtins/index.ts"
import { Placed, placed, register, withOptions } from "./Component.ts"
import { Placement, Screen } from "./Layout.ts"
import { Live } from "./Live.ts"
import { app, eventually, shell } from "./Shell.testing.ts"

const Note = Schema.Struct({ text: Schema.String })

const Hello = Html.component({ name: "Hello", props: Placed, model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: {},
  view: (h) =>
    withOptions(h, { name: "test/hello", options: Note, given: h.props.options }, ({ text }) =>
      h.main.attr("aria-label", "Hello").children(text)
    )
})

const Children = Schema.Struct({ children: Schema.Array(Placement) })

const Stack = Html.component({ name: "Stack", props: Placed, model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: {},
  view: (h) =>
    withOptions(h, { name: "test/stack", options: Children, given: h.props.options }, ({ children }) =>
      h.div
        .attrs({ role: "group", "aria-label": "Stack" })
        .children(children.map((child, index) => placed(h, child, `${index} ${child.component}`)))
    )
})

const registry = [...builtins, register("test/hello", Hello), register("test/stack", Stack)]

const showing = Effect.fnUntraced(function* (root: unknown) {
  const live = yield* Live
  const screen = yield* Schema.decodeUnknownEffect(Screen)({ name: "Test", root }).pipe(Effect.orDie)
  yield* live.commands.screensLoaded([screen])
  yield* live.commands.screenUsed(screen.name)

  return yield* shell
})

const hello = HtmlLocator.role("main", { name: "Hello" })

describe("placing components", () => {
  it.live("a screen whose root is one component shows only that component, filling the screen", () =>
    Effect.gen(function* () {
      const play = yield* showing({ component: "test/hello", options: { text: "Just me" } })
      yield* eventually(play.expect(hello).toHaveText("Just me"))
      yield* play.expect(Locator.className("column")).toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(app({ registry })))
  )

  it.live("a component can hold other components, each placed through the same registry", () =>
    Effect.gen(function* () {
      const play = yield* showing({
        component: "test/stack",
        options: {
          children: [{ component: "test/hello", options: { text: "First" } }, { component: "storm/header" }]
        }
      })

      const stack = HtmlLocator.role("group", { name: "Stack" })
      yield* eventually(play.expect(Locator.inside(stack, hello)).toHaveText("First"))
      yield* eventually(
        play
          .expect(Locator.inside(stack, Locator.inside(Locator.className("head"), Locator.tag("h1"))))
          .toHaveText("Storm")
      )
    }).pipe(Effect.scoped, Effect.provide(app({ registry })))
  )

  it.live("bad options or an unknown component show a broken slot instead of failing the screen", () =>
    Effect.gen(function* () {
      const play = yield* showing({
        component: "test/stack",
        options: { children: [{ component: "test/hello", options: { text: 4 } }, { component: "mod/missing" }] }
      })

      yield* eventually(play.expect(HtmlLocator.role("alert")).toHaveCount(2))
      yield* play.expect(Locator.text("No component is registered by this name.")).toExist()
    }).pipe(Effect.scoped, Effect.provide(app({ registry })))
  )
})
