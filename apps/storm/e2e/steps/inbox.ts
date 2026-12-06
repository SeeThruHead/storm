import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { When, Then } = createBdd(test)

const inbox = (page: Page) => page.getByRole("region", { name: "Inbox" })

const list = (page: Page) => inbox(page).getByRole("listbox", { name: "Inbox items" })

const item = (page: Page, text: string) => list(page).getByRole("option").filter({ hasText: text })

When("I open the Inbox", async ({ page }) => {
  await page
    .getByRole("navigation", { name: "Pages" })
    .getByRole("button", { name: /^Inbox/ })
    .click()
  await expect(list(page)).toBeVisible()
})

When("I pick the inbox item {string}", async ({ page }, text: string) => {
  await item(page, text).click()
  await expect(item(page, text)).toHaveAttribute("aria-selected", "true")
})

When("I press {string} in the inbox list", async ({ page }, key: string) => {
  await list(page).focus()
  await list(page).press(key)
})

When("I show the {string} inbox items", async ({ page }, tab: string) => {
  await inbox(page)
    .getByRole("group", { name: "Show" })
    .getByRole("button", { name: new RegExp(`^${tab}`) })
    .click()
})

When("I type {string} in the composer", async ({ page }, text: string) => {
  const box = page.getByRole("textbox", { name: "Message" })
  await box.pressSequentially(text)
  await expect(box).toHaveValue(text)
})

Then("the inbox shows {string}", async ({ page }, text: string) => {
  await expect(item(page, text)).toBeVisible()
})

Then("the inbox does not show {string}", async ({ page }, text: string) => {
  await expect(item(page, text)).toHaveCount(0)
})
