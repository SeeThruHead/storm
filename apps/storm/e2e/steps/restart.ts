import { expect } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { Given, When } = createBdd(test)

Given("Storm runs with a terminal holder", async ({ own }) => {
  expect(own.url).toMatch(/^http:/)
})

When("I open that Storm", async ({ page, own }) => {
  await page.goto(own.url)
  await expect(page.getByRole("navigation", { name: "Slices" })).toBeVisible()
})

When("the server restarts", async ({ own }) => {
  await own.restartServer()
})
