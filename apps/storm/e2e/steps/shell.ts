import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"
import { refusedOnSharedStorm } from "./sharedStorm.ts"

const { Given, When, Then } = createBdd(test)

const slices = (page: Page) => page.getByRole("navigation", { name: "Chats" })

const strip = (page: Page) => page.getByRole("region", { name: "Agents" })

const sliceButton = (page: Page, name: string) =>
  slices(page)
    .locator("button.slice")
    .filter({ has: page.locator(".sl-name", { hasText: name }) })

const boxOf = async (page: Page, selector: string) => {
  const box = await page.locator(selector).boundingBox()
  expect(box).not.toBeNull()

  return box ?? { x: 0, y: 0, width: 0, height: 0 }
}

Given("Storm is running", async ({ page }) => {
  const answer = await page.goto("/")
  expect(answer?.ok()).toBe(true)
})

export const openedAt = async (page: Page, url: string) => {
  await page.goto(url)
  await expect(slices(page)).toBeVisible()
  await expect(sliceButton(page, "storm-pm")).toHaveAttribute("aria-current", "true")
}

When("I open it", async ({ page }) => {
  await openedAt(page, "/")
})

Then("the columns run left to right as {string}", async ({ page }, order: string) => {
  const expected = order.split(", ")
  const columns = page.locator(".column")
  await expect(columns).toHaveCount(expected.length)
  const labels = await columns.evaluateAll((all) => all.map((column) => column.getAttribute("aria-label")))
  expect(labels).toEqual(expected)
  const lefts = await Promise.all(expected.map(async (name) => (await boxOf(page, `.column[aria-label="${name}"]`)).x))
  expect(lefts).toEqual(lefts.toSorted((left, right) => left - right))
})

Then("the {string} slot is {int} pixels tall", async ({ page }, slot: string, height: number) => {
  expect((await boxOf(page, `.slot[data-slot="${slot}"]`)).height).toBe(height)
})

Then("the {string} column is {int} pixels wide", async ({ page }, column: string, width: number) => {
  expect((await boxOf(page, `.column[aria-label="${column}"]`)).width).toBe(width)
})

When("I pick {string} in the sidebar", async ({ page }, name: string) => {
  await sliceButton(page, name).click()
})

Then("{string} is current in the sidebar", async ({ page }, name: string) => {
  await expect(sliceButton(page, name)).toHaveAttribute("aria-current", "true")
})

Then("the header reads {string}", async ({ page }, title: string) => {
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title)
})

When("I pick the first agent on the team strip", async ({ page }) => {
  await strip(page).locator("button.card").first().click()
})

Then("that agent is picked", async ({ page }) => {
  await expect(strip(page).locator("button.card").first()).toHaveAttribute("aria-pressed", "true")
})

Then("the agent panel follows that agent", async ({ page }) => {
  const name = await strip(page).locator("button.card").first().locator(".card-name").textContent()
  await expect(page.getByRole("complementary", { name: "Agent" }).getByRole("heading", { level: 2 })).toHaveText(
    name ?? ""
  )
})

When("I press Ctrl+A", async ({ page }) => {
  await page.keyboard.press("Control+a")
  await expect(page.getByRole("dialog", { name: "Ctrl+A keys" })).toBeVisible()
})

When("I press {string}", async ({ page, baseURL }, key: string) => {
  if (key === "%") refusedOnSharedStorm(page, baseURL)
  await page.keyboard.press(key)
})

Then("I see the Ctrl+A popup listing {string} and {string}", async ({ page }, first: string, second: string) => {
  const popup = page.getByRole("dialog", { name: "Ctrl+A keys" })
  await expect(popup.getByRole("button", { name: first })).toBeVisible()
  await expect(popup.getByRole("button", { name: second })).toBeVisible()
})

Then("the Ctrl+A popup is closed", async ({ page }) => {
  await expect(page.getByRole("dialog", { name: "Ctrl+A keys" })).toHaveCount(0)
})

Then("there is no agent panel", async ({ page }) => {
  await expect(page.getByRole("complementary", { name: "Agent" })).toHaveCount(0)
})

Then("there is no team strip", async ({ page }) => {
  await expect(strip(page)).toHaveCount(0)
})

Then("the shell is in the {string} theme", async ({ page }, theme: string) => {
  await expect(page.locator(".storm")).toHaveAttribute("data-theme", theme)
})

Then("the agent panel's sessions use the theme's text colour", async ({ page }) => {
  const session = page.getByRole("complementary", { name: "Agent" }).getByRole("listitem").first()
  await expect(session).toBeVisible()

  const themed = await page.locator(".storm").evaluate((root) => {
    const probe = document.createElement("span")
    probe.style.setProperty("color", "var(--text)")
    root.append(probe)
    const color = getComputedStyle(probe).color
    probe.remove()

    return color
  })

  await expect(session).toHaveCSS("color", themed)
})
