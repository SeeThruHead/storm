import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { Then } = createBdd(test)

const panel = (page: Page) => page.getByRole("complementary", { name: "Performance" })

const row = (page: Page, name: string) => panel(page).getByRole("row", { name })

Then("I see the performance numbers", async ({ page }) => {
  await expect(panel(page).getByRole("table")).toBeVisible()
})

Then("the performance numbers include {string}", async ({ page }, name: string) => {
  await expect(row(page, name)).toBeVisible({ timeout: 10_000 })
})

Then("{string} is marked over budget", async ({ page }, name: string) => {
  await expect(row(page, name).getByRole("cell", { name: "over budget" })).toBeVisible({ timeout: 10_000 })
})

Then("{string} is within its budget", async ({ page }, name: string) => {
  await expect(row(page, name).getByRole("cell", { name: "within budget" })).toBeVisible({ timeout: 10_000 })
})
