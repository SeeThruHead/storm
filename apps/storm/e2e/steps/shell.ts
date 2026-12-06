import { expect } from "@playwright/test"
import { createBdd } from "playwright-bdd"

const { Given, When, Then } = createBdd()

Given("Storm is running", async ({ request }) => {
  const answer = await request.get("/")
  expect(answer.ok()).toBe(true)
})

When("I open it", async ({ page }) => {
  await page.goto("/")
})

Then("I see the slices sidebar", async ({ page }) => {
  await expect(page.getByRole("navigation", { name: "Slices" })).toBeVisible()
})

Then("the slices sidebar lists the {string} slice", async ({ page }, name: string) => {
  await expect(page.getByRole("navigation", { name: "Slices" }).getByRole("link", { name })).toBeVisible()
})
