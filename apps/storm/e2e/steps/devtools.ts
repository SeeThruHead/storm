import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { backendPath } from "../../src/server/Traces.ts"
import { test } from "./fixtures.ts"

const { When, Then } = createBdd(test)

const inspectorFrame = (page: Page) => page.locator("iframe[data-effect-ui-devtools]")

const inspector = (page: Page) => page.frameLocator("iframe[data-effect-ui-devtools]")

const spansPath = `${backendPath}/spans`

Then("the Effect UI inspector is hidden", async ({ page }) => {
  await expect(inspectorFrame(page)).toBeAttached()
  await expect(inspectorFrame(page)).toBeHidden()
})

Then("the Effect UI inspector is shown", async ({ page }) => {
  await expect(inspectorFrame(page)).toBeVisible()
})

When("I open the Effect UI inspector", async ({ page }) => {
  await inspector(page).getByRole("button", { name: "Open the Effect UI inspector" }).click()
})

Then("its timeline holds a {string} message", async ({ page }, tag: string) => {
  await expect(inspector(page).getByLabel("Timeline, newest first")).toContainText(tag)
})

Then("{string} is nowhere in the inspector", async ({ page }, value: string) => {
  await expect(inspector(page).locator("body")).not.toContainText(value)
  expect(await inspector(page).locator("html").innerHTML()).not.toContain(value)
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
