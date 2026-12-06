import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"
import { openedAt } from "./shell.ts"

const { Given, When, Then } = createBdd(test)

const thread = (page: Page) => page.getByRole("log", { name: "Messages" })

const messageFrom = (page: Page, who: string, text: string) =>
  thread(page)
    .getByRole("article", { name: `Message from ${who}` })
    .filter({ hasText: text })

const railEntry = (page: Page, label: string) =>
  page.getByRole("navigation", { name: "Your messages" }).getByRole("button", { name: new RegExp(`: ${label}$`) })

When("I send {string}", async ({ page }, text: string) => {
  const box = page.getByRole("textbox", { name: "Message" })
  await box.pressSequentially(text)
  await box.press("Enter")
  await expect(box).toHaveValue("")
  await expect(messageFrom(page, "Shane", text).last()).toBeVisible()
  await expect(railEntry(page, text).last()).toBeVisible()
})

Then("I see my message {string} in the chat", async ({ page }, text: string) => {
  await expect(messageFrom(page, "Shane", text)).toHaveCount(1)
})

Then("{string} replies {string}", async ({ page }, who: string, text: string) => {
  await expect(messageFrom(page, who, text).last()).toBeVisible({ timeout: 10_000 })
})

When("I press Ctrl+A then {string}", async ({ page }, key: string) => {
  const popup = page.getByRole("dialog", { name: "Ctrl+A keys" })
  await thread(page).focus()
  await page.keyboard.press("Control+a")
  await expect(popup).toBeVisible()
  await page.keyboard.press(key)
  await expect(popup).toBeHidden()
})

Then("the rail marks {string} as current", async ({ page }, label: string) => {
  await expect(railEntry(page, label)).toHaveAttribute("aria-current", "true")
})

Then("{string} has the same face in the chat as on the team strip", async ({ page }, who: string) => {
  const onStrip = page.getByRole("region", { name: "Agents" }).getByRole("img", { name: new RegExp(`^${who}, `) })
  const inChat = thread(page)
    .getByRole("article", { name: `Message from ${who}` })
    .last()
    .getByRole("img")
  await expect(onStrip).toHaveCount(1)
  await expect(inChat).toHaveAttribute("src", (await onStrip.getAttribute("src")) ?? "missing")
})

When("I open {string}'s card on the team strip", async ({ page }, who: string) => {
  await page
    .getByRole("region", { name: "Agents" })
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

const question = (page: Page) => thread(page).getByRole("region", { name: /^Question from / })

const secretRequest = (page: Page) => thread(page).getByRole("region", { name: /^Secret request from / })

Then("{string} asks {string}", async ({ page }, who: string, text: string) => {
  await expect(thread(page).getByRole("region", { name: `Question from ${who}` })).toContainText(text)
})

When("I answer {string}", async ({ page }, option: string) => {
  await question(page).getByRole("button", { name: option }).click()
})

Then("the question shows I answered {string}", async ({ page }, option: string) => {
  await expect(question(page).getByText(`You answered ${option}.`)).toBeVisible()
  await expect(question(page).getByRole("button", { name: option })).toBeHidden()
})

When("I store {string} as the {string}", async ({ page }, value: string, name: string) => {
  const field = secretRequest(page).getByLabel(name)
  await field.pressSequentially(value)
  await secretRequest(page).getByRole("button", { name: "Store it" }).click()
})

Then("the secret request says the {string} is stored", async ({ page }, name: string) => {
  await expect(secretRequest(page).getByText(`${name} stored in OpenBao`)).toBeVisible()
})

Then("{string} is nowhere in the page", async ({ page }, value: string) => {
  const html = await page.content()
  const typed = await page
    .locator("input")
    .evaluateAll((inputs) => inputs.map((input) => (input instanceof HTMLInputElement ? input.value : "")))
  expect(html).not.toContain(value)
  expect(typed).not.toContain(value)
})

const card = (page: Page, title: string) => thread(page).getByRole("button", { name: new RegExp(`^${title}`) })

Then("I see a folded {string} card in the chat", async ({ page }, title: string) => {
  await expect(card(page, title)).toHaveAttribute("aria-expanded", "false")
})

When("I open the {string} card", async ({ page }, title: string) => {
  await card(page, title).click()
  await expect(card(page, title)).toHaveAttribute("aria-expanded", "true")
})

Then("it shows {string} saying {string}", async ({ page }, who: string, text: string) => {
  await expect(thread(page).getByRole("listitem").filter({ hasText: who }).filter({ hasText: text })).toBeVisible()
})

Then("{string} says a message starting {string}", async ({ page }, who: string, start: string) => {
  await expect(
    thread(page)
      .getByRole("article", { name: `Message from ${who}` })
      .filter({ hasText: start })
  ).toHaveCount(1)
})

Then("no message says {string}", async ({ page }, text: string) => {
  await expect(thread(page).getByRole("article").filter({ hasText: text })).toHaveCount(0)
})

Then("nothing in the chat runs past its right edge", async ({ page }) => {
  const edge = await thread(page).evaluate((log) => {
    const right = log.getBoundingClientRect().right
    return Math.max(...Array.from(log.querySelectorAll("*"), (each) => each.getBoundingClientRect().right)) - right
  })
  expect(edge).toBeLessThanOrEqual(0)
})

const opener = (page: Page, caption: string) => thread(page).getByRole("button", { name: `Open ${caption} full size` })

Then("I see the image {string} in the chat", async ({ page }, caption: string) => {
  await expect(opener(page, caption).getByRole("img", { name: caption })).toBeVisible()
})

When("I open the image {string}", async ({ page }, caption: string) => {
  await opener(page, caption).click()
})

Then("a dialog shows {string} full size", async ({ page }, caption: string) => {
  const dialog = page.getByRole("dialog", { name: caption })
  await expect(dialog.getByRole("img", { name: caption })).toBeVisible()
  const sizes = await dialog.getByRole("img", { name: caption }).evaluate((image) => ({
    shown: image.getBoundingClientRect().width,
    inline: Math.max(
      ...Array.from(document.querySelectorAll(".chat-item img"), (each) => each.getBoundingClientRect().width)
    )
  }))
  expect(sizes.shown).toBeGreaterThan(sizes.inline)
})

When("I press Escape", async ({ page }) => {
  await page.keyboard.press("Escape")
})

Then("no dialog is open", async ({ page }) => {
  await expect(page.getByRole("dialog")).toHaveCount(0)
})

Then("the current sidebar entry shows {string} with its face", async ({ page }, who: string) => {
  const entry = page.getByRole("navigation", { name: "Chats" }).locator('button[aria-current="true"]')
  await expect(entry.locator(".sl-name")).toHaveText(who)
  await expect(entry.getByRole("img", { name: new RegExp(`^${who}, `) })).toBeVisible()
})

Given("a Storm of its own is running", async ({ fresh }) => {
  expect(fresh.url).toMatch(/^http:/)
})

When("I open my own Storm", async ({ page, fresh }) => {
  await openedAt(page, fresh.url)
})

Then("the rail lists exactly {string}", async ({ page }, sent: string) => {
  const labels = sent.split(", ")
  const ticks = page.getByRole("navigation", { name: "Your messages" }).getByRole("button")
  await expect
    .poll(() => ticks.evaluateAll((all) => all.map((tick) => tick.getAttribute("aria-label"))))
    .toEqual(labels.map((label, index) => `Message ${index + 1} of ${labels.length}: ${label}`))
})

Then("I see my message {string} in the chat {int} times", async ({ page }, text: string, times: number) => {
  await expect(messageFrom(page, "Shane", text)).toHaveCount(times, { timeout: 10_000 })
})

Then("{string} says {string} {int} times", async ({ page }, who: string, text: string, times: number) => {
  await expect(messageFrom(page, who, text)).toHaveCount(times, { timeout: 10_000 })
})

const numbered = (count: number): ReadonlyArray<string> =>
  Array.from({ length: count }, (_, index) => `Load ${index + 1}`)

const sentQuickly = async (page: Page, text: string): Promise<void> => {
  const box = page.getByRole("textbox", { name: "Message" })
  await box.focus()
  await page.keyboard.insertText(text)
  await expect(box).toHaveValue(text)
  await box.press("Enter")
  await expect(box).toHaveValue("")
}

When("I send {int} numbered messages one after another", async ({ page }, count: number) => {
  await numbered(count).reduce((before, text) => before.then(() => sentQuickly(page, text)), Promise.resolve())
})

const setUpMargin = 30_000

Given(
  "each of the {int} messages may take {int} seconds to send and answer, so the scenario gets that long",
  ({ $testInfo }, count: number, seconds: number) => {
    $testInfo.setTimeout(count * seconds * 1000 + setUpMargin)
  }
)

Then("{string} has replied to all {int}", async ({ page, $testInfo }, who: string, count: number) => {
  await expect(
    thread(page)
      .getByRole("article", { name: `Message from ${who}` })
      .filter({ hasText: /Got it: Load \d+$/ })
  ).toHaveCount(count, { timeout: $testInfo.timeout })
})
