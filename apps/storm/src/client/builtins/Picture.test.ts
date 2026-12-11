import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { PictureRow } from "./Picture.ts"

const hostile = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" onload="document.title=\'ran\'">',
  "<script>document.title='ran'</script>",
  "</svg>"
].join("")

const src = `data:image/svg+xml,${encodeURIComponent(hostile)}`

const embedders = ["script", "iframe", "object", "embed", "svg"]

describe("a picture in the chat", () => {
  it.effect("an svg with a script shows only as an image, inline and full size, and embeds nothing", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(PictureRow, { caption: "Hostile sketch", src })
      yield* play.click(HtmlLocator.role("button", { name: "Open Hostile sketch full size" }))
      yield* play.expect(HtmlLocator.role("dialog", { name: "Hostile sketch" })).toExist()
      yield* play.expect(Locator.tag("img")).toHaveCount(2)
      yield* Effect.forEach(embedders, (tag) => play.expect(Locator.tag(tag)).toHaveCount(0))
      expect(play.root.model()).toStrictEqual({ open: true })
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
