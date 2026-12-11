import { expect } from "@playwright/test"
import { budgets } from "@storm/framework/Figures.ts"
import type { Browser, Page } from "@playwright/test"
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
  await timeline(page).getByRole("group", { name: "Who" }).getByRole("button", { name: agent, exact: true }).click()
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

const otherTimeline = (browser: Browser) => {
  const page = browser.contexts().at(-1)?.pages().at(0)

  if (page === undefined) throw new Error("The other window's Timeline is not open.")

  return timeline(page)
}

const otherRows = (browser: Browser, phrase: string) =>
  otherTimeline(browser).getByRole("list", { name: "Facts" }).locator(".tl-row").filter({ hasText: phrase })

Given("the Timeline is open in another window", async ({ browser, page: chat }) => {
  const other = await browser.newContext()
  await other.addCookies(await chat.context().cookies())
  const page = await other.newPage()
  await page.goto(new URL("/", chat.url()).href)
  await page
    .getByRole("navigation", { name: "Pages" })
    .getByRole("button", { name: /Timeline/ })
    .click()
  await expect(timeline(page)).toBeVisible()
})

Then("within the hop budget the other window's Timeline shows {string}", async ({ browser }, text: string) => {
  await expect(otherRows(browser, text).first()).toBeVisible({ timeout: budgets.hop })
})

When("I pause the other window's Timeline", async ({ browser }) => {
  await otherTimeline(browser).getByRole("button", { name: "Pause" }).click()
  await expect(otherTimeline(browser).getByRole("button", { name: "Follow live" })).toBeVisible()
})

Then(
  "the other window's Timeline offers new rows and shows no row about {string}",
  async ({ browser }, phrase: string) => {
    await expect(otherTimeline(browser).getByRole("button", { name: /^\d+ new$/ })).toBeVisible({ timeout: 10_000 })
    await expect(otherRows(browser, phrase)).toHaveCount(0)
  }
)

When("I jump to now in the other window's Timeline", async ({ browser }) => {
  await otherTimeline(browser)
    .getByRole("button", { name: /^\d+ new$/ })
    .click()
})

Then("the other window's Timeline shows {string}", async ({ browser }, text: string) => {
  await expect(otherRows(browser, text).first()).toBeVisible()
})

When("I scroll the other window's Timeline down to an older row", async ({ browser }) => {
  const row = otherTimeline(browser).getByRole("list", { name: "Facts" }).locator(".tl-line").nth(8)
  await row.evaluate((line) => {
    line.scrollIntoView({ block: "start" })
    line.setAttribute("data-reading", String(line.getBoundingClientRect().top))
  })
  await expect(otherTimeline(browser).getByRole("button", { name: "Pause" })).toBeVisible()
})

Then(
  "once {string} arrives, the row I was reading in the other window's Timeline has not moved",
  async ({ browser }, phrase: string) => {
    await expect(otherRows(browser, phrase).first()).toBeAttached({ timeout: budgets.hop })

    const moved = await otherTimeline(browser)
      .locator("[data-reading]")
      .evaluate((line) => Math.abs(line.getBoundingClientRect().top - Number(line.getAttribute("data-reading"))))

    expect(moved).toBeLessThan(1)
  }
)

const whoNames = (page: Page) =>
  timeline(page).getByRole("group", { name: "Who" }).getByRole("button").allTextContents()

Then("{string} is listed once under Who, and {string} is not", async ({ page }, listed: string, absent: string) => {
  await expect(rows(page, "Count me once").first()).toBeVisible()
  await expect.poll(async () => (await whoNames(page)).filter((name) => name === listed)).toEqual([listed])
  expect(await whoNames(page)).not.toContain(absent)
})

Then("the Timeline shows a row {string}", async ({ page }, text: string) => {
  await expect(rows(page, text).first()).toBeVisible()
})

Then("every row on the Timeline is by {string}", async ({ page }, actor: string) => {
  const actors = timeline(page).getByRole("list", { name: "Facts" }).locator(".tl-row .tl-actor")
  await expect.poll(async () => [...new Set(await actors.allTextContents())]).toEqual([actor])
})

Then("the {string} kind counts {int}", async ({ page }, kind: string, count: number) => {
  await expect(
    timeline(page)
      .getByRole("group", { name: "Kinds" })
      .getByRole("button", { name: `${kind} ${count}`, exact: true })
  ).toBeVisible()
})

Then("every row shown is a {string}", async ({ page }, kind: string) => {
  const shown = timeline(page).getByRole("list", { name: "Facts" }).locator(".tl-row .tl-kind")
  await expect(shown.first()).toBeVisible()
  await expect.poll(async () => [...new Set(await shown.allTextContents())]).toEqual([kind])
})
