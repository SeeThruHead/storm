import { Effect, Option, Schema } from "effect"
import { ThemeName } from "@storm/design-system/tokens.ts"

const fromQuery = (search: string): ThemeName =>
  Option.getOrElse(
    Schema.decodeUnknownOption(ThemeName)(new URLSearchParams(search).get("theme")),
    () => "dark" as const
  )

export const applyTheme = Effect.sync(() =>
  document.documentElement.setAttribute("data-theme", fromQuery(location.search))
)
