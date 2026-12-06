import { type Page, expect } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"
import { openedAt } from "./shell.ts"

const { Given, When } = createBdd(test)

const sameOrigin = (left: string, right: string): boolean => new URL(left).origin === new URL(right).origin

const followed = async (page: Page, url: string): Promise<void> => {
  if (sameOrigin(page.url(), url)) return
  await page.goto(url)
}

Given("a Storm on the real backend is running", async ({ real }) => {
  expect(real.url).toMatch(/^http:/)
})

When("I open the Storm on the real backend", async ({ page, real }) => {
  await openedAt(page, real.url)
})

When("the real Storm's server restarts", async ({ page, real }) => {
  await real.restartServer()
  await followed(page, real.url)
})
