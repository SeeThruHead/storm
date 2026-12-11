import { it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { example } from "../test/Example.ts"
import { Panel, PanelBody, PanelHead, PanelSub, PanelTools } from "./Panel.ts"

const Board = example((h) =>
  Panel(h, {
    label: "Board",
    children: [
      PanelHead(h, {
        title: "Board",
        children: [
          PanelSub(h, { children: "3 open" }),
          PanelTools(h, { children: h.button.attr("type", "button").children("Add") })
        ]
      }),
      PanelBody(h, { children: [h.p.children("First"), h.p.children("Second")] })
    ]
  })
)

it.effect("a panel shows its header, its tools and everything it holds", () =>
  Effect.gen(function* () {
    const play = yield* HtmlPlay.make(Board, {})
    yield* play.expect(HtmlLocator.role("region", { name: "Board" })).toExist()
    yield* play.expect(HtmlLocator.role("heading", { name: "Board" })).toExist()
    yield* play.expect(HtmlLocator.role("button", { name: "Add" })).toExist()
    yield* play.expect(Locator.text("3 open")).toExist()
    yield* play.expect(HtmlLocator.role("region", { name: "Board" })).toHaveText(/FirstSecond/)
  }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
)
