import { Schema } from "effect"
import { Screen } from "./Layout.ts"

const decodeScreen = Schema.decodeSync(Screen)

const place = (component: string, options: unknown = {}) => ({ component, options })

const slot = (name: string, height: "fill" | number, component: string) => ({
  name,
  height: height === "fill" ? height : { px: height },
  fill: place(component)
})

const sidebar = (width: number) => ({
  name: "sidebar",
  width: { px: width },
  slots: [slot("slices", "fill", "storm/sidebar"), slot("pages", 184, "storm/pages")]
})

export const standard = decodeScreen({
  name: "Standard",
  root: place("storm/columns", {
    columns: [
      sidebar(248),
      {
        name: "centre",
        width: "fill",
        slots: [
          slot("header", 48, "storm/header"),
          slot("strip", 86, "storm/strip"),
          slot("main", "fill", "storm/main")
        ]
      },
      { name: "right", width: { px: 300 }, slots: [slot("panel", "fill", "storm/agent-panel")] }
    ]
  })
})

export const focus = decodeScreen({
  name: "Focus",
  root: place("storm/columns", {
    columns: [
      {
        name: "centre",
        width: "fill",
        slots: [slot("header", 48, "storm/header"), slot("main", "fill", "storm/main")]
      },
      sidebar(220)
    ]
  })
})

export const screens: ReadonlyArray<Screen> = [standard, focus]
