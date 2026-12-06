import { describe, expect, it } from "@effect/vitest"
import { isShortcut } from "spar/devtools"
import { devtoolsShortcut } from "./Commands.ts"
import { bindings } from "./Keys.ts"

describe("Ctrl+A D", () => {
  it("is listed with the widgets as Spar's devtools", () => {
    expect(
      bindings.filter((binding) => binding.presses.includes("D")).map((binding) => [binding.group, binding.label])
    ).toStrictEqual([["Widgets", "Spar's devtools"]])
  })

  it("sends the shortcut Spar's devtools open and close on", () => {
    expect(isShortcut({ altKey: devtoolsShortcut.altKey ?? false, shiftKey: devtoolsShortcut.shiftKey ?? false })).toBe(
      true
    )
    expect(devtoolsShortcut.code).toBe("KeyD")
  })
})
