import { View } from "spar"
import { themeSheet } from "../tokens.ts"

const sheet = themeSheet()

export const ThemeStyle = View.make("ThemeStyle", {}, () => <style>{sheet}</style>)
