import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { Schema } from "effect"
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

When("I open the trace of the command that queued my first message", async ({ page }) => {
  const row = page
    .getByRole("region", { name: "Everything that happened" })
    .locator("ol li")
    .filter({ hasText: 'storm/client/Live/outboxIs [{"key"' })
    .first()

  await row.getByRole("button", { name: /^Trace / }).click()
})

Then(
  "the trace runs through {string}, {string}, {string}, {string} and {string}",
  async ({ page }, first: string, second: string, third: string, fourth: string, fifth: string) => {
    await expect.poll(() => bars(page)).toEqual(expect.arrayContaining([first, second, third, fourth, fifth]))
  }
)

const SpanRecord = Schema.Struct({ name: Schema.String, traceId: Schema.String })
const SpanRecords = Schema.fromJsonString(Schema.Array(SpanRecord))

const traceOfServerSpan = async (page: Page, url: string, name: string): Promise<string> => {
  const traceId = async () => {
    const spans = Schema.decodeSync(SpanRecords)(await page.request.get(url).then((answer) => answer.text()))

    return spans.find((span) => span.name === name)?.traceId ?? ""
  }

  await expect.poll(traceId).not.toBe("")

  return traceId()
}

const rowOfTrace = (page: Page, traceId: string) =>
  devtools(page)
    .getByRole("region", { name: "Everything that happened" })
    .locator("ol li")
    .filter({ has: page.locator("small[data-trace-id]", { hasText: traceId }) })
    .first()

Then("the devtools' history holds the {string} call", async ({ page, fresh }, name: string) => {
  const traceId = await traceOfServerSpan(page, new URL(spansPath, fresh.url).href, name)
  await rowOfTrace(page, traceId)
    .getByRole("button", { name: /^Trace / })
    .click()
  await expect.poll(() => bars(page)).toContain(`page ${name}`)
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
