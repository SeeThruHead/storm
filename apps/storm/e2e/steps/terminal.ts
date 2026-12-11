import { expect } from "@playwright/test"
import type { APIRequestContext, Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { Given, When, Then } = createBdd(test)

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

const printed = "printf 'b4b\\033[31mred\\033[0m\\303\\251\\342\\234\\223\\007end\\n'"

const expectedBytes = Buffer.concat([
  Buffer.from("b4b\u001b[31mred\u001b[0m", "latin1"),
  Buffer.from("é✓", "utf8"),
  Buffer.from("\u0007end\r\n", "latin1")
])

Given("what the server sends to the page is recorded", async ({ heard }) => {
  expect(heard.output()).toHaveLength(0)
})

When("the shell in the last pane prints colour codes, accented letters and a bell", async ({ page }) => {
  await panes(page).last().locator(".terminal-host").click()
  await page.keyboard.type(printed)
  await page.keyboard.press("Enter")
})

Then("the last pane received what the shell printed, byte for byte", async ({ page, heard }) => {
  await expect.poll(() => heard.output().includes(expectedBytes)).toBe(true)
  await expect(panes(page).last().locator(".xterm-rows")).toContainText("b4bredé✓end")
})
