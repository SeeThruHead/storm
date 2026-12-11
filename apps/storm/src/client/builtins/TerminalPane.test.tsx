import { expect, it } from "@effect/vitest"
import * as ScreensFake from "@storm/terminal/ScreensFake.ts"
import { Effect } from "effect"
import * as Testing from "spar/testing"
import * as Client from "../shell/Client.ts"
import { Shell } from "../shell/Shell.tsx"
import { layerFake } from "../shell/StormApi.testing.ts"
import { builtins } from "./index.ts"

const ctrlA = Effect.sync(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "a", ctrlKey: true })))

const key = (press: string) => Effect.sync(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: press })))

const chord = (press: string) => Effect.andThen(ctrlA, key(press))

const paneTitles = () => Array.from(document.querySelectorAll(".terminal-pane .pane-title")).map((t) => t.textContent)

const pickedSlice = () => document.querySelector('.slice[aria-current="true"] .sl-name')?.textContent

const started = Effect.fnUntraced(function* (fake: Effect.Success<typeof ScreensFake.make>) {
  yield* Testing.mount(Shell)
  yield* Testing.eventually(() => expect(pickedSlice()).toBe("storm-pm"))

  return fake
})

it.live("Ctrl+A % splits into a shell whose output and typing travel over RPC, and Ctrl+A x closes it", () =>
  Effect.gen(function* () {
    const fake = yield* ScreensFake.make

    yield* Effect.gen(function* () {
      yield* started(fake)
      yield* chord("%")

      const screen = yield* fake.next
      const prompt = yield* ScreensFake.shows(screen, "shane@fake $ ")
      yield* screen.type("echo storm\r")
      const echoed = yield* ScreensFake.shows(screen, "echo storm\r")

      expect(prompt).toContain("shane@fake $ ")
      expect(echoed).toContain("echo storm\r")
      expect(paneTitles()).toEqual(["shell for storm-pm"])

      yield* chord("x")
      yield* Testing.eventually(() => expect(paneTitles()).toEqual([]))
    }).pipe(Effect.scoped, Effect.provide(Client.layer(builtins, layerFake, fake.layer)))
  })
)

it.live("an agent's own terminals are counted on its card and shown as panes only when asked", () =>
  Effect.gen(function* () {
    const fake = yield* ScreensFake.make

    yield* Effect.gen(function* () {
      yield* started(fake)
      yield* Testing.findText("1 terminal")
      expect(paneTitles()).toEqual([])

      yield* Testing.findText("storm-lead").pipe(Effect.map((name) => name.closest("button")?.click()))
      yield* chord("t")

      const screen = yield* fake.next
      const shown = yield* ScreensFake.shows(screen, "storm-lead@sthdev")

      expect(shown).toContain("storm-lead@sthdev")
      expect(paneTitles()).toEqual(["shell"])
    }).pipe(Effect.scoped, Effect.provide(Client.layer(builtins, layerFake, fake.layer)))
  })
)
