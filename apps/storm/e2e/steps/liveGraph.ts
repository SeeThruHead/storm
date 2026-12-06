import { expect } from "@playwright/test"
import type { Browser, Locator, Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { Given, Then } = createBdd(test)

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

Then("the {string} node lists {string}", async ({ browser }, node: string, entry: string) => {
  const queues = graphWindow(browser).getByRole("list", { name: "Queues" })
  await expect(queues.getByText(new RegExp(`^${node}: .*${entry}`))).toBeAttached({ timeout: 10_000 })
})
