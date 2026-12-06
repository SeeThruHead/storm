import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import * as Testing from "spar/testing"
import { builtins } from "../builtins/index.ts"
import * as Client from "./Client.ts"
import { Shell } from "./Shell.tsx"
import { layerFake, screensFake } from "./StormApi.testing.ts"

const shell = Client.layer(builtins, layerFake, screensFake)

const ctrlA = Effect.sync(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "a", ctrlKey: true })))

const key = (press: string) => Effect.sync(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: press })))

const columnNames = () =>
  Array.from(document.querySelectorAll(".column")).map((column) => column.getAttribute("aria-label"))

const pick = (slice: string) =>
  Effect.map(Testing.findText(slice), (name) => {
    name.closest("button")?.click()
  })

const pickedSlice = () => document.querySelector('.slice[aria-current="true"] .sl-name')?.textContent

it.live("the standard screen lays out sidebar, centre and agent panel from the fake backend over RPC", () =>
  Effect.gen(function* () {
    yield* Testing.mount(Shell)
    yield* Testing.find("navigation", "Chats")
    yield* Testing.eventually(() => expect(pickedSlice()).toBe("storm-pm"))
    yield* Testing.find("region", "Agents")
    yield* Testing.find("complementary", "Agent")
    expect(columnNames()).toEqual(["sidebar", "centre", "right"])
  }).pipe(Effect.scoped, Effect.provide(shell))
)

it.live("picking a slice in the sidebar moves the header and team to that slice", () =>
  Effect.gen(function* () {
    yield* Testing.mount(Shell)
    yield* pick("homelab-keeper")
    yield* Testing.eventually(() => expect(pickedSlice()).toBe("homelab-keeper"))
    yield* Testing.eventually(() => expect(document.querySelector(".head h1")?.textContent).toBe("Homelab"))
  }).pipe(Effect.scoped, Effect.provide(shell))
)

it.live("Ctrl+A opens the key popup and the next key runs its command and closes it", () =>
  Effect.gen(function* () {
    yield* Testing.mount(Shell)
    yield* Testing.eventually(() => expect(pickedSlice()).toBe("storm-pm"))
    yield* ctrlA
    yield* Testing.find("dialog", "Ctrl+A keys")
    yield* key("s")
    yield* Testing.gone("dialog", "Ctrl+A keys")
    yield* Testing.eventually(() => expect(pickedSlice()).toBe("homelab-keeper"))
  }).pipe(Effect.scoped, Effect.provide(shell))
)

it.live("a key outside the bindings closes the popup without doing anything", () =>
  Effect.gen(function* () {
    yield* Testing.mount(Shell)
    yield* Testing.eventually(() => expect(pickedSlice()).toBe("storm-pm"))
    yield* ctrlA
    yield* Testing.find("dialog", "Ctrl+A keys")
    yield* key("q")
    yield* Testing.gone("dialog", "Ctrl+A keys")
    expect(pickedSlice()).toBe("storm-pm")
  }).pipe(Effect.scoped, Effect.provide(shell))
)

it.live("swapping to the focus screen config rearranges and deletes slots with no code change", () =>
  Effect.gen(function* () {
    yield* Testing.mount(Shell)
    yield* Testing.eventually(() => expect(columnNames()).toEqual(["sidebar", "centre", "right"]))
    yield* ctrlA
    yield* Testing.find("dialog", "Ctrl+A keys")
    yield* key("L")
    yield* Testing.eventually(() => expect(columnNames()).toEqual(["centre", "sidebar"]))
    yield* Testing.gone("complementary", "Agent")
    yield* Testing.gone("region", "Agents")
  }).pipe(Effect.scoped, Effect.provide(shell))
)
