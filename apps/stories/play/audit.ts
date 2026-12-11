import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { Schema } from "effect"
import { createRequire } from "node:module"

const Audit = Schema.Struct({
  violations: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      help: Schema.String,
      nodes: Schema.Array(Schema.Struct({ html: Schema.String }))
    })
  )
})

const axeScript = createRequire(import.meta.url).resolve("axe-core/axe.min.js")

export const accessibilityProblems = async (page: Page): Promise<ReadonlyArray<string>> => {
  await page.addScriptTag({ path: axeScript })

  const found = await page.evaluate(async () => {
    const run: unknown = Reflect.get(Reflect.get(globalThis, "axe") ?? {}, "run")

    return typeof run === "function"
      ? run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })
      : { violations: [{ id: "axe-missing", help: "axe did not load", nodes: [] }] }
  })

  return Schema.decodeUnknownSync(Audit)(found).violations.map(
    (violation) => `${violation.id}: ${violation.help} (${violation.nodes.map((node) => node.html).join(" ")})`
  )
}

export const expectAccessible = async (page: Page): Promise<void> => {
  expect(await accessibilityProblems(page)).toEqual([])
}

export const expectNoSidewaysScroll = async (page: Page): Promise<void> => {
  const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
  expect(scrolls).toBe(false)
}

export const cutTexts = (page: Page, selector: string): Promise<ReadonlyArray<string>> =>
  page.evaluate(
    (within) =>
      Array.from(document.querySelectorAll(within))
        .filter((each) => each.scrollWidth > each.clientWidth || each.scrollHeight > each.clientHeight)
        .map((each) => each.textContent ?? ""),
    selector
  )
