import { readFileSync } from "node:fs"
import { join } from "node:path"
import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { Given, When, Then } = createBdd(test)

const tokenCookie = "storm_token"

const messageFrom = (page: Page, who: string, text: string) =>
  page
    .getByRole("log", { name: "Messages" })
    .getByRole("article", { name: `Message from ${who}` })
    .filter({ hasText: text })

Given("the browser carries the token in {string}'s vault", async ({ page, own }, agent: string) => {
  const token = readFileSync(join(own.data, "secrets", agent, "storm-token"), "utf8")
  await page
    .context()
    .addCookies([{ name: tokenCookie, value: token, url: own.url, httpOnly: true, sameSite: "Strict" }])
})

When("I send {string} as {string}", async ({ page }, text: string, agent: string) => {
  const box = page.getByRole("textbox", { name: "Message" })
  await box.pressSequentially(text)
  await box.press("Enter")
  await expect(box).toHaveValue("")
  await expect(messageFrom(page, agent, text)).toBeVisible()
})

Then("the chat shows {string} from {string}, not from Shane", async ({ page }, text: string, agent: string) => {
  await expect(messageFrom(page, agent, text)).toHaveCount(1)
  await expect(messageFrom(page, "Shane", text)).toHaveCount(0)
})
