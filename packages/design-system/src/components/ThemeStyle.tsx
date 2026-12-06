import { themeSheet } from "../tokens.ts"

const sheet = themeSheet()

export const ThemeStyle = () => <style>{sheet}</style>
