import type { ColourToken, Palette } from "./tokens.ts"

export type Rgba = { readonly r: number; readonly g: number; readonly b: number; readonly a: number }

const hexPattern = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i

const rgbaPattern = /^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)$/

const opaque = { r: 0, g: 0, b: 0, a: 1 }

const fromHex = (match: RegExpExecArray): Rgba => {
  const [r, g, b] = match.slice(1, 4).map((part) => parseInt(part, 16))

  return { r: r ?? 0, g: g ?? 0, b: b ?? 0, a: 1 }
}

const fromRgba = (match: RegExpExecArray): Rgba => {
  const [r, g, b, a] = match.slice(1, 5).map(Number)

  return { r: r ?? 0, g: g ?? 0, b: b ?? 0, a: a ?? 1 }
}

export const parseColour = (text: string): Rgba => {
  const hex = hexPattern.exec(text)

  if (hex !== null) return fromHex(hex)
  const rgba = rgbaPattern.exec(text)

  if (rgba !== null) return fromRgba(rgba)

  return opaque
}

export const over = (top: Rgba, bottom: Rgba): Rgba => ({
  r: top.r * top.a + bottom.r * (1 - top.a),
  g: top.g * top.a + bottom.g * (1 - top.a),
  b: top.b * top.a + bottom.b * (1 - top.a),
  a: 1
})

const channel = (value: number): number => {
  const unit = value / 255

  return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4
}

export const luminance = (colour: Rgba): number =>
  0.2126 * channel(colour.r) + 0.7152 * channel(colour.g) + 0.0722 * channel(colour.b)

export const ratio = (first: Rgba, second: Rgba): number => {
  const [light, dark] = [luminance(first), luminance(second)].toSorted((a, b) => b - a)

  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05)
}

export type Pairing = {
  readonly text: ColourToken
  readonly on: ReadonlyArray<ColourToken>
}

export const contrastOf = (palette: Palette, pairing: Pairing): number => {
  const ground = pairing.on.reduceRight<Rgba>((below, token) => over(parseColour(palette[token]), below), opaque)

  return ratio(over(parseColour(palette[pairing.text]), ground), ground)
}

export const textPairings: ReadonlyArray<Pairing> = [
  ...(["text", "strong", "muted", "faint"] as const).flatMap((text) =>
    (["chrome", "canvas", "surface", "raised", "selected", "hover"] as const).map((on) => ({ text, on: [on] }))
  ),
  { text: "accent", on: ["surface"] },
  { text: "accent", on: ["raised"] },
  { text: "accent", on: ["chrome"] },
  { text: "accent", on: ["accent-soft", "surface"] },
  { text: "accent", on: ["accent-soft", "chrome"] },
  { text: "accent", on: ["accent-soft", "selected"] },
  { text: "accent-ink", on: ["accent"] },
  { text: "done", on: ["done-soft", "surface"] },
  { text: "done", on: ["done-soft", "chrome"] },
  { text: "blocked", on: ["blocked-soft", "surface"] },
  { text: "blocked", on: ["blocked-soft", "chrome"] },
  { text: "working", on: ["surface"] },
  { text: "start", on: ["chrome"] },
  { text: "add-fg", on: ["add-bg", "canvas"] },
  { text: "del-fg", on: ["del-bg", "canvas"] },
  { text: "code-kw", on: ["canvas"] },
  { text: "code-str", on: ["canvas"] },
  { text: "code-num", on: ["canvas"] },
  { text: "code-call", on: ["canvas"] },
  { text: "term-fg", on: ["term-bg"] },
  { text: "term-dim", on: ["term-bg"] },
  { text: "term-ok", on: ["term-bg"] },
  { text: "term-bad", on: ["term-bg"] },
  { text: "term-warn", on: ["term-bg"] },
  { text: "person", on: ["person-soft", "surface"] }
]

export const aaText = 4.5
