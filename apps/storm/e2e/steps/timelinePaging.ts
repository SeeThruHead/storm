import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { seededEvents } from "../seeded.ts"
import { test } from "./fixtures.ts"
import { openedAt } from "./shell.ts"

const { Given, When, Then } = createBdd(test)

const pagingWithin = 60_000

const timeline = (page: Page) => page.getByRole("region", { name: "Timeline" })

const lines = (page: Page) => timeline(page).getByRole("list", { name: "Facts" }).locator(".tl-line")

const startOfTimeline = (page: Page) => timeline(page).getByText("Start of the Timeline", { exact: true })

const seededNumber = /^seeded event (\d+)$/

const seededNumbers = (page: Page): Promise<ReadonlyArray<number>> =>
  timeline(page)
    .getByRole("list", { name: "Facts" })
    .locator(".tl-row .tl-text")
    .allTextContents()
    .then((texts) => texts.flatMap((text) => (seededNumber.exec(text.trim()) ?? []).slice(1).map(Number)))

const scrolledToStart = async (page: Page): Promise<void> => {
  await expect(async () => {
    await lines(page).last().scrollIntoViewIfNeeded()
    await expect(startOfTimeline(page)).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: pagingWithin })
}

const chip = (page: Page, kind: string) =>
  timeline(page)
    .getByRole("group", { name: "Kinds" })
    .getByRole("button", { name: new RegExp(`^${kind} \\d+$`) })

const countOn = async (page: Page, kind: string): Promise<number> =>
  Number(/(\d+)$/.exec((await chip(page, kind).textContent()) ?? "")?.[1] ?? Number.NaN)

Given("a Storm with seeded events is running", async ({ seeded }) => {
  expect(seeded.url).toMatch(/^http:/)
})

When("I open the seeded Storm", async ({ page, seeded }) => {
  await openedAt(page, seeded.url)
})

When("I show the Timeline's {string}", async ({ page }, range: string) => {
  await timeline(page).getByRole("group", { name: "Time" }).getByRole("button", { name: range, exact: true }).click()
})

When("I scroll the Timeline back to its start", async ({ page }) => {
  await scrolledToStart(page)
})

Then("every seeded event is listed exactly once, newest first", async ({ page }) => {
  const expected = Array.from({ length: seededEvents }, (_, index) => seededEvents - index)
  await expect.poll(() => seededNumbers(page), { timeout: pagingWithin }).toEqual(expected)
})

Then("the {string} kind counts exactly the rows it lists", async ({ page }, kind: string) => {
  await expect(chip(page, kind)).toBeVisible()
  await chip(page, kind).click()
  await scrolledToStart(page)
  await expect(async () => {
    const listed = await lines(page).count()
    const counted = await countOn(page, kind)
    expect(listed).toBeGreaterThan(0)
    expect(listed).toBe(counted)
  }).toPass({ timeout: pagingWithin })
  await chip(page, kind).click()
})
