import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { Schema } from "effect"
import { createRequire } from "node:module"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { Then } = createBdd(test)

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

const accessibilityProblems = async (page: Page): Promise<ReadonlyArray<string>> => {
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

Then("axe finds no accessibility problems on the page", async ({ page }) => {
  expect(await accessibilityProblems(page)).toEqual([])
})
