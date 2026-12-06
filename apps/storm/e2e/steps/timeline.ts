import { expect } from "@playwright/test"
import type { Browser, Locator, Page } from "@playwright/test"
import type { DataTable } from "playwright-bdd"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { Given, When, Then } = createBdd(test)

const timeline = (page: Page) => page.getByRole("region", { name: "Timeline" })

const rows = (page: Page, phrase: string) =>
  timeline(page).getByRole("list", { name: "Facts" }).locator(".tl-row").filter({ hasText: phrase })

When("I open the Timeline", async ({ page }) => {
  await page
    .getByRole("navigation", { name: "Pages" })
    .getByRole("button", { name: /Timeline/ })
    .click()
  await expect(timeline(page)).toBeVisible()
})

Then("the rows about {string} are, newest first:", async ({ page }, phrase: string, table: DataTable) => {
  const expected = table.hashes().map((row) => [row["actor"], row["kind"], row["text"]].join(" | "))
  const shown = rows(page, phrase)
  await expect
    .poll(async () =>
      shown.evaluateAll((all) =>
        all.map((row) =>
          [".tl-actor", ".tl-kind", ".tl-text"].map((part) => row.querySelector(part)?.textContent ?? "").join(" | ")
        )
      )
    )
    .toEqual(expected)
})

When("I show only the {string} kind", async ({ page }, kind: string) => {
  await timeline(page)
    .getByRole("group", { name: "Kinds" })
    .getByRole("button", { name: new RegExp(`^${kind} \\d+$`) })
    .click()
})

When("I show every kind again", async ({ page }) => {
  const pressed = timeline(page).getByRole("group", { name: "Kinds" }).locator('button[aria-pressed="true"]')
  await pressed.first().click()
  await expect(pressed).toHaveCount(0)
})

When("I show only what {string} did", async ({ page }, agent: string) => {
  await timeline(page).getByRole("group", { name: "Agent" }).getByRole("button", { name: agent, exact: true }).click()
})

When("I open the row {string}", async ({ page }, text: string) => {
  await rows(page, text).first().click()
})

const levels = (page: Page) => timeline(page).getByRole("group", { name: "Level" })

Then("the timeline level is {string}", async ({ page }, name: string) => {
  await expect(levels(page).getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true")
})

When("I pick the {string} level", async ({ page }, name: string) => {
  await levels(page).getByRole("button", { name, exact: true }).click()
})

Then("the timeline has rows about {string}", async ({ page }, phrase: string) => {
  await expect(rows(page, phrase).first()).toBeVisible()
})

const arrivalBudgetMs = 1000

const sentAt = new Map<string, number>()

const otherTimeline = (browser: Browser): Locator => {
  const page = browser.contexts().at(-1)?.pages().at(0)
  if (page === undefined) throw new Error("The other window's Timeline is not open.")

  return timeline(page)
}

Then("every row on the Timeline is by {string}", async ({ page }, actor: string) => {
  const actors = timeline(page).getByRole("list", { name: "Facts" }).locator(".tl-row .tl-actor")
  await expect(actors.first()).toBeVisible()
  await expect.poll(async () => [...new Set(await actors.allTextContents())]).toEqual([actor])
})

Given("the Timeline is open in another window", async ({ browser, page: chat }) => {
  const other = await browser.newContext()
  await other.addCookies(await chat.context().cookies())
  const page = await other.newPage()
  await page.goto(new URL("/", chat.url()).href)
  await page
    .getByRole("navigation", { name: "Pages" })
    .getByRole("button", { name: /Timeline/ })
    .click()
  await expect(timeline(page).getByRole("list", { name: "Facts" }).locator(".tl-row").first()).toBeVisible()
})

When("I send {string} and start the clock", async ({ page }, text: string) => {
  const box = page.getByRole("textbox", { name: "Message" })
  await box.pressSequentially(text)
  sentAt.set(text, performance.now())
  await box.press("Enter")
})

Then("the other window's Timeline shows {string} within the arrival budget", async ({ browser }, row: string) => {
  const sent = [...sentAt.entries()].find(([text]) => row.endsWith(text))
  if (sent === undefined) throw new Error(`No clock was started for a message in "${row}".`)
  const shown = otherTimeline(browser).getByRole("list", { name: "Facts" }).locator(".tl-row").filter({ hasText: row })
  await expect(shown.first()).toBeVisible({ timeout: 10_000 })
  const tookMs = performance.now() - sent[1]

  expect(tookMs, `took ${Math.round(tookMs)} ms against a budget of ${arrivalBudgetMs} ms`).toBeLessThanOrEqual(
    arrivalBudgetMs
  )
})
