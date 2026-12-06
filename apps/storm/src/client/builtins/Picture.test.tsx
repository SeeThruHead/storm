import { expect, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { fireEvent } from "@testing-library/dom"
import { DateTime, Effect } from "effect"
import { Reactive, compose, withProps } from "spar"
import * as Testing from "spar/testing"
import type { Picture } from "../shell/Thread.ts"
import { PictureRow } from "./Picture.tsx"

const hostile = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" onload="document.title=\'ran\'">',
  "<script>document.title='ran'</script>",
  "</svg>"
].join("")

const picture: Picture = {
  _tag: "Picture",
  key: "p1",
  who: NodeName.make("storm-pm"),
  at: DateTime.makeUnsafe(0),
  caption: "Hostile sketch",
  src: `data:image/svg+xml,${encodeURIComponent(hostile)}`
}

const embedders = "script, iframe, object, embed, svg"

it.live("an svg with a script shows only as an image, inline and full size, and runs nothing", () =>
  Effect.gen(function* () {
    const Example = compose(withProps({}))(() => <PictureRow picture={Reactive.succeed(picture)} />)
    yield* Testing.mount(Example)
    const opener = yield* Testing.find("button", "Open Hostile sketch full size")
    fireEvent.click(opener)
    yield* Testing.find("dialog", "Hostile sketch")

    const images = Array.from(document.querySelectorAll("img"), (image) => image.getAttribute("src"))
    expect(images).toStrictEqual([picture.src, picture.src])
    expect(document.querySelectorAll(embedders)).toHaveLength(0)
    expect(document.title).not.toBe("ran")
  }).pipe(Effect.scoped)
)
