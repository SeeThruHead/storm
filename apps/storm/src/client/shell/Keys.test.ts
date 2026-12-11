import { describe, expect, it } from "@effect/vitest"
import { bindings, isPrefix } from "./Keys.ts"

describe("Ctrl+A D", () => {
  it("is listed with the widgets as the Effect UI inspector", () => {
    expect(
      bindings.filter((binding) => binding.presses.includes("D")).map((binding) => [binding.group, binding.label])
    ).toStrictEqual([["Widgets", "the Effect UI inspector"]])
  })
})

describe("the prefix", () => {
  it("is Ctrl with A, in either case", () => {
    expect([
      isPrefix({ ctrlKey: true, key: "a" }),
      isPrefix({ ctrlKey: true, key: "A" }),
      isPrefix({ ctrlKey: false, key: "a" })
    ]).toStrictEqual([true, true, false])
  })
})
