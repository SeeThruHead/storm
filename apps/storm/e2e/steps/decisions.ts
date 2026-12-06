import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { When, Then } = createBdd(test)

const timeline = (page: Page) => page.getByRole("region", { name: "Timeline" })

const marksOf = (page: Page, kind: string, phrase: string) =>
  timeline(page)
    .getByRole("list", { name: "Facts" })
    .locator(".tl-line")
    .filter({ hasText: phrase })
    .getByRole("group", { name: `Mark ${kind}` })

const lineOf = (page: Page, kind: string, phrase: string) =>
  timeline(page)
    .getByRole("list", { name: "Facts" })
    .locator(".tl-line")
    .filter({ hasText: phrase })
    .filter({ has: page.getByRole("group", { name: `Mark ${kind}` }) })

const decisionsButton = (page: Page) =>
  timeline(page).locator(".tl-filters").getByRole("button", { name: "Decisions", exact: true })

const markFilter = (page: Page) => timeline(page).getByRole("group", { name: "Marks" })

When("I show the Decisions", async ({ page }) => {
  await expect(decisionsButton(page)).toHaveAttribute("aria-pressed", "false")
  await decisionsButton(page).click()
  await expect(markFilter(page)).toBeVisible()
})

When("I leave the Decisions", async ({ page }) => {
  await decisionsButton(page).click()
  await expect(markFilter(page)).toBeHidden()
})

Then("the {word} about {string} shows {string}", async ({ page }, kind: string, phrase: string, detail: string) => {
  await expect(lineOf(page, kind, phrase).locator(".tl-why").filter({ hasText: detail })).toBeVisible()
})

Then(
  "the {word} about {string} offers the marks {string}",
  async ({ page }, kind: string, phrase: string, all: string) => {
    await expect(marksOf(page, kind, phrase).getByRole("button")).toHaveText(all.split(", "))
  }
)

When("I mark the {word} about {string} {string}", async ({ page }, kind: string, phrase: string, mark: string) => {
  await marksOf(page, kind, phrase).getByRole("button", { name: mark, exact: true }).click()
})

Then("the {word} about {string} is marked {string}", async ({ page }, kind: string, phrase: string, mark: string) => {
  const chosen = marksOf(page, kind, phrase).getByRole("button", { name: mark, exact: true })
  await expect(chosen).toHaveAttribute("aria-pressed", "true")
  await expect(chosen).toHaveAttribute("aria-busy", "false")
})

Then("no {word} about {string} is listed", async ({ page }, kind: string, phrase: string) => {
  await expect(lineOf(page, kind, phrase)).toHaveCount(0)
})
