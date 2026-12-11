import type { Screens } from "@storm/terminal/Screen.ts"
import { Effect, Layer, Schedule, Schema } from "effect"
import { BrowserHost } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { builtins } from "../builtins/index.ts"
import * as Client from "./Client.ts"
import type { Registry } from "./Component.ts"
import { Shell } from "./Shell.ts"
import { layerFake, screensFake } from "./StormApi.testing.ts"

export const app = ({
  registry = builtins,
  screens = screensFake
}: { readonly registry?: Registry; readonly screens?: Layer.Layer<Screens> } = {}) =>
  Layer.mergeAll(Client.layer({ registry, api: layerFake, screens }), TestHost.layer())

const soon = { schedule: Schedule.spaced("20 millis"), times: 150 }

class NotYet extends Schema.TaggedError<NotYet, { readonly brand: unique symbol }>()("NotYet", {
  message: Schema.String
}) {}

export const eventually = <E, R>(check: Effect.Effect<void, E, R>) =>
  check.pipe(
    Effect.catchDefect((defect) => Effect.fail(NotYet.make({ message: String(defect) }))),
    Effect.retry(soon)
  )

export const shell = HtmlPlay.make(Shell, {})

export type ShellPlay = Effect.Success<typeof shell>

export const pickedSlice = Locator.inside(
  Locator.className("slice").pipe(Locator.and(Locator.attr("aria-current", "true"))),
  Locator.className("sl-name")
)

export const column = (name: string) => Locator.className("column").pipe(Locator.and(Locator.attr("aria-label", name)))

export const keyPopup = HtmlLocator.role("dialog", { name: "Ctrl+A keys" })

export const chord = (play: ShellPlay, key: string) => Effect.andThen(play.press("a", { ctrl: true }), play.press(key))

export const inDocument = Effect.fnUntraced(function* (screens: Layer.Layer<Screens>) {
  const root = yield* Effect.acquireRelease(
    Effect.sync(() => document.body.appendChild(document.createElement("div"))),
    (made) => Effect.sync(() => made.remove())
  )

  yield* Layer.build(
    BrowserHost.mount(Shell, {}, root).pipe(
      Layer.provide(Client.layer({ registry: builtins, api: layerFake, screens }))
    )
  )

  return root
})

export const pressInDocument = (key: string, ctrl: boolean = false) =>
  Effect.sync(() => document.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey: ctrl, cancelable: true })))

export const chordInDocument = (key: string) => Effect.andThen(pressInDocument("a", true), pressInDocument(key))

export const textsOf = (root: Element, selector: string): ReadonlyArray<string> =>
  Array.from(root.querySelectorAll(selector), (found) => found.textContent ?? "")

export const until = <A>(read: () => A, holds: (value: A) => boolean) =>
  Effect.suspend(() => {
    const value = read()

    return holds(value) ? Effect.succeed(value) : Effect.fail(value)
  }).pipe(Effect.retry(soon))
