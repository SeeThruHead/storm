import type { Html } from "effect/ui/html"
import { themeSheet } from "../tokens.ts"

const sheet = themeSheet()

export const ThemeStyle = <M>(h: Html.H<M>) => h.el("style").children(sheet)
