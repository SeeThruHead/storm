import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { When, Then } = createBdd(test)

const devtools = (page: Page) => page.getByRole("complementary", { name: "Spar devtools" })

Then("Spar's devtools are hidden", async ({ page }) => {
  await expect(page.locator("[data-spar-devtools]")).toBeAttached()
  await expect(devtools(page)).toBeHidden()
})

Then("Spar's devtools are open", async ({ page }) => {
  await expect(devtools(page).getByRole("button", { name: "Devtools" })).toHaveAttribute("aria-expanded", "true")
})

const spansPath = "/@spar/backend/0/spans"

const bars = (page: Page) =>
  page
    .getByRole("list", { name: "Spans" })
    .locator("li")
    .evaluateAll((all) =>
      all.map((bar) => `${bar.getAttribute("data-where")} ${bar.querySelector("strong")?.textContent}`)
    )

When("I open the trace of the command that queued {string}", async ({ page }, text: string) => {
  const row = page
    .getByRole("region", { name: "Everything that happened" })
    .locator("ol li")
    .filter({ hasText: "storm/client/Live/sendQueued" })
    .filter({ hasText: text })
  await row.getByRole("button", { name: /^Trace / }).click()
})

Then(
  "the trace runs through {string}, {string}, {string}, {string} and {string}",
  async ({ page }, first: string, second: string, third: string, fourth: string, fifth: string) => {
    await expect.poll(() => bars(page)).toEqual(expect.arrayContaining([first, second, third, fourth, fifth]))
  }
)

const tracedSends = (page: Page) =>
  devtools(page)
    .getByRole("region", { name: "Everything that happened" })
    .locator("ol li")
    .filter({ hasText: "socket /rpc/ws sent" })
    .filter({ has: page.getByRole("button", { name: /^Trace / }) })

const shows = (page: Page, span: string) =>
  expect
    .poll(() => bars(page), { timeout: 1000 })
    .toContain(span)
    .then(() => true)
    .catch(() => false)

const traceHolds = async (page: Page, span: string, at: number): Promise<boolean> => {
  if (at < 0) return false
  await tracedSends(page)
    .nth(at)
    .getByRole("button", { name: /^Trace / })
    .click()
  if (await shows(page, span)) return true
  return traceHolds(page, span, at - 1)
}

Then("the devtools' history holds the {string} call", async ({ page }, name: string) => {
  expect(await traceHolds(page, `page ${name}`, (await tracedSends(page).count()) - 1)).toBe(true)
})

Then("{string} is nowhere in the devtools", async ({ page }, value: string) => {
  await expect(devtools(page)).not.toContainText(value)
  expect(await page.locator("[data-spar-devtools]").innerHTML()).not.toContain(value)
})

const spansText = async (url: string, fetch: (url: string) => Promise<string>, holding: string) => {
  await expect.poll(async () => (await fetch(url)).includes(holding)).toBe(true)
  return fetch(url)
}

Then(
  "the server's spans hold the {string} call but not {string}",
  async ({ page, fresh }, call: string, value: string) => {
    const text = await spansText(
      new URL(spansPath, fresh.url).href,
      (url) => page.request.get(url).then((answer) => answer.text()),
      call
    )
    expect(text).not.toContain(value)
  }
)

When(
  "a request reaches the server carrying the token {string} in a cookie, a header and the query",
  async ({ page, fresh }, token: string) => {
    const answer = await page.request.get(new URL(`/?token=${token}`, fresh.url).href, {
      headers: { authorization: `Bearer ${token}`, cookie: `storm_token=${token}` }
    })
    expect(answer.status()).toBe(401)
  }
)

Then(
  "the server's spans hold the {string} request but not {string}",
  async ({ page, fresh }, method: string, token: string) => {
    const text = await spansText(
      new URL(spansPath, fresh.url).href,
      (url) => page.request.get(url).then((answer) => answer.text()),
      `"http.request.method":"${method}"`
    )
    expect(text).not.toContain(token)
  }
)
