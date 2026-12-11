import { describe, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { app, chord, column, eventually, keyPopup, pickedSlice, shell } from "./Shell.testing.ts"

describe("the shell", () => {
  it.live("the standard screen lays out sidebar, centre and agent panel from the fake backend over RPC", () =>
    Effect.gen(function* () {
      const play = yield* shell
      yield* eventually(play.expect(pickedSlice).toHaveText("storm-pm"))
      yield* play.expect(HtmlLocator.role("navigation", { name: "Chats" })).toExist()
      yield* play.expect(HtmlLocator.role("region", { name: "Agents" })).toExist()
      yield* play.expect(HtmlLocator.role("complementary", { name: "Agent" })).toExist()
      yield* play.expect(Locator.className("column")).toHaveCount(3)
      yield* Effect.forEach(["sidebar", "centre", "right"], (name) => play.expect(column(name)).toExist())
    }).pipe(Effect.scoped, Effect.provide(app()))
  )

  it.live("picking a slice in the sidebar moves the header and team to that slice", () =>
    Effect.gen(function* () {
      const play = yield* shell
      yield* eventually(play.expect(pickedSlice).toHaveText("storm-pm"))
      yield* play.click(HtmlLocator.role("button", { name: /homelab-keeper/ }))
      yield* eventually(play.expect(pickedSlice).toHaveText("homelab-keeper"))
      yield* eventually(play.expect(Locator.inside(Locator.className("head"), Locator.tag("h1"))).toHaveText("Homelab"))
    }).pipe(Effect.scoped, Effect.provide(app()))
  )

  it.live("Ctrl+A opens the key popup and the next key runs its command and closes it", () =>
    Effect.gen(function* () {
      const play = yield* shell
      yield* eventually(play.expect(pickedSlice).toHaveText("storm-pm"))
      yield* play.press("a", { ctrl: true })
      yield* play.expect(keyPopup).toExist()
      yield* play.press("s")
      yield* play.expect(keyPopup).toHaveCount(0)
      yield* eventually(play.expect(pickedSlice).toHaveText("homelab-keeper"))
    }).pipe(Effect.scoped, Effect.provide(app()))
  )

  it.live("a key outside the bindings closes the popup without doing anything", () =>
    Effect.gen(function* () {
      const play = yield* shell
      yield* eventually(play.expect(pickedSlice).toHaveText("storm-pm"))
      yield* chord(play, "q")
      yield* play.expect(keyPopup).toHaveCount(0)
      yield* play.expect(pickedSlice).toHaveText("storm-pm")
    }).pipe(Effect.scoped, Effect.provide(app()))
  )

  it.live("swapping to the focus screen config rearranges and deletes slots with no code change", () =>
    Effect.gen(function* () {
      const play = yield* shell
      yield* eventually(play.expect(Locator.className("column")).toHaveCount(3))
      yield* chord(play, "L")
      yield* eventually(play.expect(Locator.className("column")).toHaveCount(2))
      yield* Effect.forEach(["centre", "sidebar"], (name) => play.expect(column(name)).toExist())
      yield* play.expect(HtmlLocator.role("complementary", { name: "Agent" })).toHaveCount(0)
      yield* play.expect(HtmlLocator.role("region", { name: "Agents" })).toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(app()))
  )
})
