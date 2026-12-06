import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"
import { refusedOnSharedStorm } from "./sharedStorm.ts"

const { When, Then } = createBdd(test)

const panes = (page: Page) => page.locator(".terminal-pane")

const lastPane = (page: Page) => panes(page).last()

When(/^I open (\d+) terminal panes?$/, async ({ page, baseURL }, count: string) => {
  refusedOnSharedStorm(page, baseURL)
  await Array.from({ length: Number(count) }).reduce<Promise<void>>(async (before, _, index) => {
    await before
    await page.keyboard.press("Control+a")
    await page.keyboard.press("%")
    await expect(panes(page)).toHaveCount(index + 1)
  }, Promise.resolve())
})

Then("{int} terminal pane(s) is/are open", async ({ page }, count: number) => {
  await expect(panes(page)).toHaveCount(count)
  await expect(lastPane(page).locator(".xterm-rows")).toBeVisible()
})

When("I type {string} in the last pane", async ({ page }, text: string) => {
  await lastPane(page).locator(".terminal-host").click()
  await page.keyboard.type(text)
  await page.keyboard.press("Enter")
})

Then("the last pane shows {string}", async ({ page }, text: string) => {
  await expect(lastPane(page).locator(".xterm-rows")).toContainText(text, { timeout: 15_000 })
})

When("I close every terminal pane", async ({ page }) => {
  const count = await panes(page).count()
  await Array.from({ length: Number(count) }).reduce<Promise<void>>(async (before, _, index) => {
    await before
    await lastPane(page).locator(".terminal-host").click()
    await page.keyboard.press("Control+a")
    await page.keyboard.press("x")
    await expect(panes(page)).toHaveCount(count - index - 1)
  }, Promise.resolve())
})

const firstPane = (page: Page) => panes(page).first()

When("I open another terminal pane", async ({ page, baseURL }) => {
  refusedOnSharedStorm(page, baseURL)
  const before = await panes(page).count()
  await page.keyboard.press("Control+a")
  await page.keyboard.press("%")
  await expect(panes(page)).toHaveCount(before + 1)
})

When("I type {string} in the first pane", async ({ page }, text: string) => {
  await firstPane(page).locator(".terminal-host").click()
  await page.keyboard.type(text)
  await page.keyboard.press("Enter")
})

Then("the first pane shows {string}", async ({ page }, text: string) => {
  await expect(firstPane(page).locator(".xterm-rows")).toContainText(text, { timeout: 15_000 })
})
