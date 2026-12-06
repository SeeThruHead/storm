import { expect } from "@playwright/test"
import type { APIRequestContext, Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { When, Then } = createBdd(test)

const panes = (page: Page) => page.locator(".terminal-pane")

const devServer = (port: number) =>
  `bun -e 'Bun.serve({ port: ${port}, fetch: () => new Response("storm dev server") }); console.log("serving on " + ${port})'`

const answer = async (request: APIRequestContext, port: number): Promise<string> => {
  const response = await request.get(`http://127.0.0.1:${port}/`, { timeout: 2_000 }).catch(() => undefined)
  return response === undefined ? "no answer" : await response.text()
}

Then("a terminal pane is open", async ({ page }) => {
  await expect(panes(page)).toHaveCount(1)
  await expect(panes(page).locator(".xterm-rows")).toBeVisible()
})

Then("there is no terminal pane", async ({ page }) => {
  await expect(panes(page)).toHaveCount(0)
})

When("I start a dev server in the pane", async ({ page, devPort }) => {
  await panes(page).locator(".terminal-host").click()
  await page.keyboard.type(devServer(devPort))
  await page.keyboard.press("Enter")
})

Then("the dev server answers {string}", async ({ request, devPort }, expected: string) => {
  await expect.poll(() => answer(request, devPort), { timeout: 10_000 }).toBe(expected)
})

Then("the dev server no longer answers", async ({ request, devPort }) => {
  await expect.poll(() => answer(request, devPort), { timeout: 10_000 }).toBe("no answer")
})

When("I reload the browser", async ({ page }) => {
  await page.reload()
})

Then("the pane shows the dev server serving", async ({ page, devPort }) => {
  await expect(panes(page).locator(".xterm-rows")).toContainText(`serving on ${devPort}`, { timeout: 15_000 })
})
