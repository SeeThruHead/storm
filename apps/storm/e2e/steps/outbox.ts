import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { When, Then } = createBdd(test)

const thread = (page: Page) => page.getByRole("log", { name: "Messages" })

const waiting = (page: Page, text: string) => thread(page).locator(".chat-sending").filter({ hasText: text })

const messageFrom = (page: Page, who: string, text: string) =>
  thread(page)
    .getByRole("article", { name: `Message from ${who}` })
    .filter({ hasText: text })

When("the line to the server goes down", async ({ line }) => {
  await line.down()
})

When("the line to the server comes back", ({ line }) => {
  line.up()
})

When("I send {string} while the line is down", async ({ page }, text: string) => {
  const box = page.getByRole("textbox", { name: "Message" })
  await box.pressSequentially(text)
  await box.press("Enter")
  await expect(box).toHaveValue("")
})

Then("{string} is waiting to send", async ({ page }, text: string) => {
  await expect(waiting(page, text)).toBeVisible()
  await expect(messageFrom(page, "Shane", text)).toHaveCount(0)
})

Then("{string} replies {string} exactly once", async ({ page }, who: string, text: string) => {
  await expect(messageFrom(page, who, text).last()).toBeVisible({ timeout: 15_000 })
  await expect(messageFrom(page, who, text)).toHaveCount(1)
})

Then("nothing is waiting to send", async ({ page }) => {
  await expect(thread(page).locator(".chat-sending")).toHaveCount(0)
})
