import { describe, expect, it } from "@effect/vitest"
import { aaText, contrastOf, over, parseColour, ratio, textPairings } from "./contrast.ts"
import { colourTokens, themeSheet, themes } from "./tokens.ts"

describe("the palettes", () => {
  it.each(Object.entries(themes))(
    "%s keeps every text colour at AA contrast on every ground it is used on",
    (_name, palette) => {
      const failing = textPairings
        .map((pairing) => ({ pairing, contrast: contrastOf(palette, pairing) }))
        .filter(({ contrast }) => contrast < aaText)
        .map(({ pairing, contrast }) => `${pairing.text} on ${pairing.on.join(" over ")}: ${contrast.toFixed(2)}`)

      expect(failing).toEqual([])
    }
  )
})

const declared = (rule: string) => colourTokens.filter((token) => rule.includes(`  --${token}: `))

describe("the theme sheet", () => {
  const sheet = themeSheet()

  it("makes graphite dark the default and switches to light by the data-theme attribute alone", () => {
    expect(sheet).toContain(":root {\n  color-scheme: dark;")
    expect(sheet).toContain('[data-theme="light"] {\n  color-scheme: light;')
    expect(sheet).toContain("--surface: #fbfbfa;")
  })

  it("declares every colour token in every theme, and the shape once", () => {
    const rules = sheet.split("\n}")

    expect(rules.slice(0, 3).map(declared)).toEqual([colourTokens, colourTokens, colourTokens])
    expect(sheet.match(/--radius-lg:/g)).toHaveLength(1)
  })
})

describe("contrast", () => {
  it("is 21 for black on white and 1 for a colour on itself, whichever comes first", () => {
    expect(ratio(parseColour("#000000"), parseColour("#ffffff"))).toBeCloseTo(21)
    expect(ratio(parseColour("#ffffff"), parseColour("#000000"))).toBeCloseTo(21)
    expect(ratio(parseColour("#96b2d7"), parseColour("#96b2d7"))).toBe(1)
  })

  it("lays a translucent colour over the ground beneath it", () => {
    expect(over(parseColour("rgba(255, 255, 255, 0.5)"), parseColour("#000000"))).toEqual({
      r: 127.5,
      g: 127.5,
      b: 127.5,
      a: 1
    })
  })

  it("reads a value it cannot parse as opaque black, so a bad token fails the contrast law", () => {
    expect(parseColour("tomato")).toEqual({ r: 0, g: 0, b: 0, a: 1 })
  })
})
