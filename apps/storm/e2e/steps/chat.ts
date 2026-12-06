import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"

const { When, Then } = createBdd()

const thread = (page: Page) => page.getByRole("log", { name: "Messages" })

const messageFrom = (page: Page, who: string, text: string) =>
  thread(page)
    .getByRole("article", { name: `Message from ${who}` })
    .filter({ hasText: text })

When("I send {string}", async ({ page }, text: string) => {
  const box = page.getByRole("textbox", { name: "Message" })
  await box.pressSequentially(text)
  await box.press("Enter")
  await expect(box).toHaveValue("")
  await expect(messageFrom(page, "Shane", text)).toBeVisible()
})

Then("I see my message {string} in the chat", async ({ page }, text: string) => {
  await expect(messageFrom(page, "Shane", text)).toHaveCount(1)
})

Then("{string} replies {string}", async ({ page }, who: string, text: string) => {
  await expect(messageFrom(page, who, text)).toBeVisible({ timeout: 10_000 })
})

When("I press Ctrl+A then {string}", async ({ page }, key: string) => {
  await thread(page).focus()
  await page.keyboard.press("Control+a")
  await page.keyboard.press(key)
})

Then("the rail marks {string} as current", async ({ page }, label: string) => {
  const rail = page.getByRole("navigation", { name: "Your messages" })
  await expect(rail.getByRole("button", { name: new RegExp(`: ${label}$`) })).toHaveAttribute("aria-current", "true")
})

Then("{string} has the same face in the chat as on the team strip", async ({ page }, who: string) => {
  const onStrip = page.getByRole("region", { name: "Team" }).getByRole("img", { name: new RegExp(`^${who}, `) })
  const inChat = thread(page)
    .getByRole("article", { name: `Message from ${who}` })
    .last()
    .getByRole("img")
  await expect(onStrip).toHaveCount(1)
  await expect(inChat).toHaveAttribute("src", (await onStrip.getAttribute("src")) ?? "missing")
})

When("I open {string}'s card on the team strip", async ({ page }, who: string) => {
  await page
    .getByRole("region", { name: "Team" })
    .locator("button.card")
    .filter({ has: page.getByRole("img", { name: new RegExp(`^${who}, `) }) })
    .click()
})

Then("the chat is with {string}", async ({ page }, who: string) => {
  await expect(page.getByRole("region", { name: `Chat with ${who}` })).toBeVisible()
})

Then("I do not see my message {string} in the chat", async ({ page }, text: string) => {
  await expect(messageFrom(page, "Shane", text)).toHaveCount(0)
})

Then("I can read along but not send", async ({ page }) => {
  await expect(page.getByRole("textbox", { name: "Message" })).toBeDisabled()
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled()
})

Then("the composer asks for a message to {string}", async ({ page }, who: string) => {
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveAttribute("placeholder", `Message ${who}`)
})
