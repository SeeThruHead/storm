import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"

const { Then } = createBdd()

const panel = (page: Page) => page.getByRole("complementary", { name: "Performance" })

Then("I see the performance numbers", async ({ page }) => {
  await expect(panel(page).getByRole("table")).toBeVisible()
})

Then("the performance numbers include {string}", async ({ page }, row: string) => {
  await expect(panel(page).getByRole("row", { name: row })).toBeVisible({ timeout: 10_000 })
})

Then("no performance number is over budget", async ({ page }) => {
  const over = panel(page).locator('tr[data-over="true"]')
  await expect(over, `over budget: ${(await over.allTextContents()).join("; ")}`).toHaveCount(0)
})
