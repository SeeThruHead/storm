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

When("the line to the server comes back", async ({ page, line }) => {
  const reconnected = page.waitForEvent("websocket", {
    predicate: (socket) => socket.url().endsWith("/rpc/ws"),
    timeout: 10_000
  })
  line.up()
  await reconnected
})

When("I send {string} while the line is down", async ({ page }, text: string) => {
  const box = page.getByRole("textbox", { name: "Message" })
  await box.pressSequentially(text)
  await box.press("Enter")
  await expect(box).toHaveValue("")
})

const notConfirmed = async (page: Page, text: string) => {
  const row = waiting(page, text)
  await expect(row.getByRole("status")).toContainText("may or may not have arrived")
  await expect(row.getByRole("button", { name: "Send again" })).toBeVisible()
  await expect(messageFrom(page, "Shane", text)).toHaveCount(0)
}

Then("{string} is not confirmed", async ({ page }, text: string) => {
  await notConfirmed(page, text)
})

Then("{string} is still not confirmed", async ({ page }, text: string) => {
  await notConfirmed(page, text)
  await expect(messageFrom(page, "storm-pm", `Got it: ${text}`)).toHaveCount(0)
})

When("I send {string} again", async ({ page }, text: string) => {
  await waiting(page, text).getByRole("button", { name: "Send again" }).click()
})

Then("{string} replies {string} exactly once", async ({ page }, who: string, text: string) => {
  await expect(messageFrom(page, who, text).last()).toBeVisible({ timeout: 15_000 })
  await expect(messageFrom(page, who, text)).toHaveCount(1)
})

Then("nothing is waiting to send", async ({ page }) => {
  await expect(thread(page).locator(".chat-sending")).toHaveCount(0)
})
