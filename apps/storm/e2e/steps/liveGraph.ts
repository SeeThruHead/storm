import { expect } from "@playwright/test"
import type { Browser, Locator, Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import type { DataTable } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { Given, When, Then } = createBdd(test)

const liveGraph = (page: Page) => page.getByRole("region", { name: "Live graph" })

const graphWindow = (browser: Browser): Locator => {
  const page = browser.contexts().at(-1)?.pages().at(0)
  if (page === undefined) throw new Error("The live graph window is not open.")

  return liveGraph(page)
}

Given("the live graph is open in another window", async ({ browser, page: chat }) => {
  const other = await browser.newContext()
  await other.addCookies(await chat.context().cookies())
  const page = await other.newPage()
  await page.goto(new URL("/", chat.url()).href)
  await page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: /Graph/ }).click()
  await expect(liveGraph(page)).toBeVisible()
})

Given(
  "the live graph is open in another window on a device that asks for less motion",
  async ({ browser, page: chat }) => {
    const other = await browser.newContext({ reducedMotion: "reduce" })
    await other.addCookies(await chat.context().cookies())
    const page = await other.newPage()
    await page.goto(new URL("/", chat.url()).href)
    await page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: /Graph/ }).click()
    await expect(liveGraph(page)).toBeVisible()
  }
)

Then("the live graph counts messages on its edges and draws nothing travelling", async ({ browser }) => {
  const graph = graphWindow(browser)
  const passes = graph.locator(".graph-pass")
  await expect(
    graph
      .locator(".edge-count")
      .filter({ hasText: /^[1-9]\d*$/ })
      .first()
  ).toBeVisible({ timeout: 10_000 })
  await expect(passes.first()).toBeAttached()
  await expect(passes.first()).toBeHidden()
})
Then(
  "the live graph shows a message moving from {string} to {string}",
  async ({ browser }, from: string, to: string) => {
    const moving = graphWindow(browser).getByRole("list", { name: "Messages moving" })
    await expect(moving.getByText(`${from} to ${to}`, { exact: true }).first()).toBeAttached({ timeout: 10_000 })
  }
)

Then(
  "the live graph shows a message on its way from {string} to {string}",
  async ({ browser }, from: string, to: string) => {
    const onTheWay = graphWindow(browser).getByRole("list", { name: "Messages on the way" })
    await expect(onTheWay.getByText(`${from} to ${to}`, { exact: true }).first()).toBeAttached({ timeout: 10_000 })
  }
)

Then("the live graph shows each node as its kind:", async ({ page }, table: DataTable) => {
  const nodes = liveGraph(page).getByRole("list", { name: "Nodes" })
  await Promise.all(
    table.hashes().map(({ node, kind }) => expect(nodes.getByText(`${node}, ${kind}`, { exact: true })).toBeAttached())
  )
})

Then("the {string} node lists {string}", async ({ browser }, node: string, entry: string) => {
  const queues = graphWindow(browser).getByRole("list", { name: "Queues" })
  await expect(queues.getByText(new RegExp(`^${node}: .*${entry}`))).toBeAttached({ timeout: 10_000 })
})

When("I open the Graph page", async ({ page }) => {
  await page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: /Graph/ }).click()
  await expect(liveGraph(page).locator(".graph-node").first()).toBeVisible()
})

const graphFocused = (page: Page): Promise<boolean> =>
  liveGraph(page).evaluate((region) => document.activeElement === region)

const tabUntilGraph = async (page: Page, left: number): Promise<void> => {
  if (await graphFocused(page)) return
  if (left === 0) throw new Error("Tab never reached the live graph.")
  await page.keyboard.press("Tab")
  await tabUntilGraph(page, left - 1)
}

When("I tab to the live graph and press the right arrow", async ({ page }) => {
  await page.locator("body").focus()
  await tabUntilGraph(page, 60)
  await expect(liveGraph(page)).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowRight")
})

Then("the live graph has scrolled sideways", async ({ page }) => {
  await expect.poll(() => liveGraph(page).evaluate((region) => region.scrollLeft)).toBeGreaterThan(0)
})
