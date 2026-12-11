import type { IconName } from "@storm/graph/Events.ts"
import type { Html } from "effect/ui/html"

type Circle = { readonly cx: number; readonly cy: number; readonly r: number }

type Glyph = {
  readonly circles: ReadonlyArray<Circle>
  readonly framed: boolean
  readonly paths: ReadonlyArray<string>
}

const lines = (...paths: ReadonlyArray<string>): Glyph => ({ circles: [], framed: false, paths })

const glyphs: Readonly<Record<IconName, Glyph>> = {
  speech: lines("M4 5h16v11H10l-6 4z"),
  prompt: lines("M5 7l5 5-5 5M12 17h7"),
  branch: {
    circles: [
      { cx: 6, cy: 6, r: 2.5 },
      { cx: 6, cy: 18, r: 2.5 },
      { cx: 18, cy: 18, r: 2.5 }
    ],
    framed: false,
    paths: ["M6 8.5v7M18 15.5V10a3 3 0 0 0-3-3h-4"]
  },
  flask: lines("M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3"),
  question: {
    circles: [{ cx: 12, cy: 12, r: 9 }],
    framed: false,
    paths: ["M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6M12 17h.01"]
  },
  alert: lines("M12 3l10 18H2zM12 10v5M12 18h.01"),
  rocket: lines("M12 16V4M6 10l6-6 6 6M5 20h14"),
  page: { circles: [], framed: true, paths: ["M8 9h8M8 13h8M8 17h5"] }
}

const frame = <M>(h: Html.H<M>) => h.rect.attrs({ x: "4", y: "4", width: "16", height: "16", rx: "2" })

export const Icon = <M>(h: Html.H<M>, { icon }: { readonly icon: IconName }) => {
  const glyph = glyphs[icon]

  return h.svg
    .class("tl-icon")
    .attrs({
      viewBox: "0 0 24 24",
      "aria-hidden": "true",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    })
    .children(
      glyph.circles.map(({ cx, cy, r }) => h.circle.attrs({ cx: String(cx), cy: String(cy), r: String(r) })),
      glyph.framed ? frame(h) : null,
      glyph.paths.map((d) => h.path.attr("d", d))
    )
}
