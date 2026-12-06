export type Look = {
  readonly fontFamily: string
  readonly fontSize: number
  readonly fontWeight: number
  readonly fontWeightBold: number
  readonly background: string
  readonly foreground: string
  readonly cursor: string
  readonly selectionBackground: string
  readonly selectionForeground: string
  readonly palette: ReadonlyArray<string>
}

const tomorrowNight = ["#000000", "#cc6666", "#b5bd68", "#f0c574", "#80a1bd", "#b294ba", "#8abdb6", "#fffefe"]

export const shane: Look = {
  fontFamily: '"SauceCodePro Nerd Font Mono", "SauceCodePro Nerd Font", "Source Code Pro", monospace',
  fontSize: 16,
  fontWeight: 500,
  fontWeightBold: 700,
  background: "#1d1f21",
  foreground: "#c4c8c5",
  cursor: "#c4c8c5",
  selectionBackground: "#363a41",
  selectionForeground: "#1d1f21",
  palette: [...tomorrowNight, ...tomorrowNight]
}
