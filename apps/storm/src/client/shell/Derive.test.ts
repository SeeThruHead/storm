import { describe, expect, it } from "@effect/vitest"
import { composerHint } from "./Derive.ts"
import { initialState } from "./Live.ts"

describe("composerHint", () => {
  it("asks for a plain message while nothing has loaded", () => {
    expect(composerHint(initialState)).toBe("Message")
  })
})
