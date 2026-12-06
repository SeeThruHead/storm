import { describe, expect, it } from "@effect/vitest"
import { fireEvent, screen } from "@testing-library/dom"
import { Deferred, Effect, SubscriptionRef } from "effect"
import { Reactive } from "spar"
import { jsx } from "spar/jsx-runtime"
import * as Testing from "spar/testing"

const waitingOn = (ready: Deferred.Deferred<void>) =>
  Effect.fn("Slow")(
    function* () {
      yield* Deferred.await(ready)

      return yield* Effect.succeed({})
    },
    Effect.map(() => jsx("option", { value: "b", children: "B" })),
  )

describe("an element beside, or around, one that is still mounting", () => {
  it.live("can be pressed and is named as soon as it is on the page", () =>
    Effect.gen(function* () {
      const ready = yield* Deferred.make<void>()
      const pressed = yield* SubscriptionRef.make<ReadonlyArray<string>>([])
      const note = (name: string) => SubscriptionRef.update(pressed, (all) => [...all, name])
      const Slow = waitingOn(ready)
      const Page = () =>
        jsx("main", {
          onClick: note("main"),
          "aria-label": "Page",
          children: [
            jsx("select", { children: jsx(Slow, {}) }),
            jsx("button", {
              title: "Save it",
              disabled: Reactive.succeed(false),
              onClick: note("button"),
              children: "Save",
            }),
          ],
        })

      yield* Testing.mount(Page)

      const save = yield* Testing.find("button", "Save")

      expect(document.querySelector("option")).toBeNull()
      expect(save.getAttribute("title")).toBe("Save it")
      expect(document.querySelector("main")?.getAttribute("aria-label")).toBe("Page")
      yield* Effect.sync(() => fireEvent.click(save))
      yield* Testing.eventually(() => expect(screen.getByRole("button")).toBe(save))
      expect(yield* SubscriptionRef.get(pressed)).toEqual(["button", "main"])
      yield* Deferred.succeed(ready, undefined)
      yield* Testing.eventually(() => expect(document.querySelector("option")).not.toBeNull())
    }),
  )

  it.live("has what depends on its children set once they are there", () =>
    Effect.gen(function* () {
      const ready = yield* Deferred.make<void>()
      const Slow = waitingOn(ready)
      const Page = () =>
        jsx("main", {
          children: [
            jsx("select", {
              "aria-label": "Letter",
              value: "b",
              children: [jsx("option", { value: "a", children: "A" }), jsx(Slow, {})],
            }),
            jsx("div", { id: "pane", scrollTop: 7, children: jsx("p", { children: "long" }) }),
          ],
        })

      yield* Testing.mount(Page)

      const select = yield* Testing.find("combobox", "Letter")
      const pane = document.querySelector("#pane")

      expect(select).toHaveProperty("value", "a")
      expect(pane).toHaveProperty("scrollTop", 0)
      yield* Deferred.succeed(ready, undefined)
      yield* Testing.eventually(() => expect(select).toHaveProperty("value", "b"))
      expect(pane).toHaveProperty("scrollTop", 7)
    }),
  )
})
