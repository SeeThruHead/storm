import { Schema } from "effect"

export const colourTokens = [
  "chrome",
  "canvas",
  "surface",
  "raised",
  "hover",
  "selected",
  "border",
  "text",
  "strong",
  "muted",
  "faint",
  "accent",
  "accent-ink",
  "accent-soft",
  "working",
  "done",
  "done-soft",
  "blocked",
  "blocked-soft",
  "idle",
  "start",
  "add-bg",
  "add-fg",
  "del-bg",
  "del-fg",
  "term-bg",
  "term-fg",
  "term-dim",
  "term-ok",
  "term-bad",
  "term-warn",
  "code-kw",
  "code-str",
  "code-num",
  "code-call",
  "person",
  "person-soft",
  "scrim",
  "shadow",
  "float",
  "float-border",
  "float-shadow"
] as const

export type ColourToken = (typeof colourTokens)[number]

export type Palette = Readonly<Record<ColourToken, string>>

export const ThemeName = Schema.Literals(["dark", "light"])

export type ThemeName = typeof ThemeName.Type

export const graphiteDark: Palette = {
  chrome: "#101114",
  canvas: "#131518",
  surface: "#17191d",
  raised: "#25272b",
  hover: "#2c2e31",
  selected: "#262629",
  border: "#222428",
  text: "#e3e3e4",
  strong: "#ffffff",
  muted: "#a0a2a6",
  faint: "#94969b",
  accent: "#96b2d7",
  "accent-ink": "#101114",
  "accent-soft": "rgba(150, 178, 215, 0.14)",
  working: "#e0b45c",
  done: "#8cc79c",
  "done-soft": "rgba(140, 199, 156, 0.14)",
  blocked: "#f0705f",
  "blocked-soft": "rgba(240, 112, 95, 0.13)",
  idle: "#5e5f62",
  start: "#76a8ff",
  "add-bg": "rgba(152, 195, 121, 0.12)",
  "add-fg": "#a9d38f",
  "del-bg": "rgba(224, 108, 117, 0.13)",
  "del-fg": "#ef8f97",
  "term-bg": "#17191d",
  "term-fg": "#e6e7e9",
  "term-dim": "#8b8f95",
  "term-ok": "#98c379",
  "term-bad": "#e8838b",
  "term-warn": "#d19a66",
  "code-kw": "#c678dd",
  "code-str": "#98c379",
  "code-num": "#d19a66",
  "code-call": "#61afef",
  person: "#d3aef2",
  "person-soft": "rgba(211, 174, 242, 0.16)",
  scrim: "rgba(0, 0, 0, 0.62)",
  shadow: "0 20px 50px rgba(0, 0, 0, 0.55)",
  float: "rgba(37, 39, 43, 0.92)",
  "float-border": "rgba(255, 255, 255, 0.08)",
  "float-shadow": "0 20px 44px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.04)"
}

export const graphiteLight: Palette = {
  ...graphiteDark,
  chrome: "#ececea",
  canvas: "#f1f1ef",
  surface: "#fbfbfa",
  raised: "#e6e6e3",
  hover: "#dcdcd9",
  selected: "#e2e2df",
  border: "#dadad6",
  text: "#1f2023",
  strong: "#0b0c0e",
  muted: "#55575c",
  faint: "#5e6065",
  accent: "#2e5b94",
  "accent-ink": "#ffffff",
  "accent-soft": "rgba(61, 106, 163, 0.12)",
  working: "#9a6a0c",
  done: "#1f6e3b",
  "done-soft": "rgba(46, 125, 74, 0.12)",
  blocked: "#b52e1f",
  "blocked-soft": "rgba(194, 59, 44, 0.1)",
  idle: "#a3a4a7",
  start: "#2f62c9",
  "add-bg": "#e3f2e6",
  "add-fg": "#1c7044",
  "del-bg": "#f9e5e3",
  "del-fg": "#ae2c25",
  "code-kw": "#8a3a84",
  "code-str": "#2b7438",
  "code-num": "#8f5500",
  "code-call": "#2d5ba3",
  person: "#6b3fa0",
  "person-soft": "rgba(107, 63, 160, 0.12)",
  scrim: "rgba(10, 10, 8, 0.4)",
  shadow: "0 20px 50px rgba(0, 0, 0, 0.2)",
  float: "rgba(255, 255, 255, 0.94)",
  "float-border": "rgba(0, 0, 0, 0.1)",
  "float-shadow": "0 16px 36px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.14)"
}

export const themes: Readonly<Record<ThemeName, Palette>> = { dark: graphiteDark, light: graphiteLight }

export const shapeTokens = {
  "font-sans": '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif',
  "font-mono": '"JetBrains Mono", "Source Code Pro", ui-monospace, Menlo, monospace',
  radius: "6px",
  "radius-lg": "10px",
  "pad-x": "16px"
} as const

export type Shape = Readonly<Record<keyof typeof shapeTokens, string>>

const declarations = (values: Readonly<Record<string, string>>): string =>
  Object.entries(values)
    .map(([name, value]) => `  --${name}: ${value};`)
    .join("\n")

const themeRule = (name: ThemeName, palette: Palette): string =>
  `[data-theme="${name}"] {\n  color-scheme: ${name};\n${declarations(palette)}\n}`

export const themeSheet = (
  palettes: Readonly<Record<ThemeName, Palette>> = themes,
  shape: Shape = shapeTokens
): string =>
  [
    `:root {\n  color-scheme: dark;\n${declarations(shape)}\n${declarations(palettes.dark)}\n}`,
    themeRule("dark", palettes.dark),
    themeRule("light", palettes.light)
  ].join("\n")
