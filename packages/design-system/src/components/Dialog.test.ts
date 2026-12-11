import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { example, toggled } from "../test/Example.ts"
import { Dialog, DialogFoot } from "./Dialog.ts"

const Page = example(
  (h, model) =>
    h.main.children(
      h.p.children("Behind the dialog"),
      model.on
        ? Dialog(h, {
            title: "Rename the slice",
            onClose: toggled,
            children: [
              h.p.children("Pick a new name."),
              DialogFoot(h, { children: h.button.class("btn").attr("type", "button").children("Cancel") })
            ]
          })
        : null
    ),
  true
)

const renaming = HtmlLocator.role("dialog", { name: "Rename the slice" })

it.effect("a dialog opens as a modal with its title as its name, and a close request closes it", () =>
  Effect.gen(function* () {
    const play = yield* HtmlPlay.make(Page, {})
    yield* play.expect(renaming).toExist()
    expect(play.root.get(renaming).props?.["open"]).toBe("modal")
    yield* play.expect(Locator.text("Behind the dialog")).toExist()
    yield* play.fire(renaming, "cancel", { cancelable: true })
    yield* play.expect(renaming).toHaveCount(0)
  }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
)
