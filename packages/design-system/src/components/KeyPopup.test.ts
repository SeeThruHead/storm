import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { ctrlAKeys } from "../samples.ts"
import { example, noted } from "../test/Example.ts"
import { KeyPopup } from "./KeyPopup.ts"

const Popup = example((h) => KeyPopup(h, { prefix: "Ctrl+A", groups: ctrlAKeys, onKey: noted }))

it.effect("the key popup lists every next key by group, and clicking one reports the key it stands for", () =>
  Effect.gen(function* () {
    const play = yield* HtmlPlay.make(Popup, {})
    yield* play.expect(HtmlLocator.role("dialog", { name: "Ctrl+A keys" })).toExist()
    yield* play
      .expect(Locator.inside(HtmlLocator.role("region", { name: "Panes" }), HtmlLocator.role("button")))
      .toHaveCount(3)

    yield* play.click(HtmlLocator.role("button", { name: /agent after, before/ }))
    expect(play.root.model()?.noted).toEqual(["n"])
  }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
)
