import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { When, Then } = createBdd(test)

const settings = (page: Page) => page.getByRole("region", { name: "Settings" })

const entry = (page: Page, name: string) =>
  page.locator("button.slice").filter({ has: page.locator(".sl-name", { hasText: name }) })

When("I open Settings", async ({ page }) => {
  await page
    .getByRole("navigation", { name: "Pages" })
    .getByRole("button", { name: /^Settings/ })
    .click()
  await expect(settings(page)).toBeVisible()
})

When("I place {string} in the sidebar as {string}", async ({ page }, rule: string, placement: string) => {
  await settings(page)
    .getByRole("combobox", { name: `${rule}: sidebar` })
    .selectOption({ label: placement })
})

When("I save the mapping", async ({ page }) => {
  await settings(page).getByRole("button", { name: "Save the mapping" }).click()
  await expect(settings(page).getByRole("status")).toHaveText("The mapping is saved.")
})

When("I pick the {string} theme in Settings", async ({ page }, theme: string) => {
  await settings(page).getByRole("combobox", { name: "Theme" }).selectOption({ label: theme })
})

Then("the sidebar shows {string}", async ({ page }, name: string) => {
  await expect(entry(page, name)).toBeVisible()
})

Then("the sidebar does not show {string}", async ({ page }, name: string) => {
  await expect(entry(page, name)).toHaveCount(0)
})

Then("Storm opened in another window is in the {string} theme", async ({ browser, page }, theme: string) => {
  const other = await browser.newContext()
  await other.addCookies(await page.context().cookies())
  const second = await other.newPage()
  await second.goto(page.url())
  await expect(second.locator(".storm")).toHaveAttribute("data-theme", theme)
  await other.close()
})
