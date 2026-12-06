import { expect } from "@playwright/test"
import type { APIRequestContext, Page } from "@playwright/test"
import { Schema } from "effect"
import { createBdd } from "playwright-bdd"
import type { FreshStorm } from "../ownStorm.ts"
import { ownerTokenIn, test } from "./fixtures.ts"

const { When, Then } = createBdd(test)

const thread = (page: Page) => page.getByRole("log", { name: "Messages" })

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

Then("nothing is waiting to send", async ({ page }) => {
  await expect(thread(page).locator(".chat-sending")).toHaveCount(0)
})

When("the answer to my next {string} is lost", ({ line }, tag: string) => {
  line.losesAnswerTo(tag)
})

When("I type {string} and press Enter", async ({ page }, text: string) => {
  const box = page.getByRole("textbox", { name: "Message" })
  await box.pressSequentially(text)
  await box.press("Enter")
  await expect(box).toHaveValue("")
})

Then("my message {string} is in the chat exactly once", async ({ page }, text: string) => {
  await expect(messageFrom(page, "Shane", text).last()).toBeVisible()
  await expect(messageFrom(page, "Shane", text)).toHaveCount(1)
})

Then("{string} replies {string} exactly once", async ({ page }, who: string, text: string) => {
  await expect(messageFrom(page, who, text).last()).toBeVisible({ timeout: 15_000 })
  await expect(messageFrom(page, who, text)).toHaveCount(1)
})

Then("nothing has failed to send", async ({ page }) => {
  await expect(page.getByLabel("Changes not yet saved")).toBeHidden()
})

const listTerminals = '{"_tag":"Request","id":"1","tag":"ListTerminals","payload":{},"headers":[]}\n'

const TerminalsAnswer = Schema.fromJsonString(
  Schema.TaggedStruct("Exit", { exit: Schema.Struct({ value: Schema.Array(Schema.Unknown) }) })
)

const terminalCount = async (request: APIRequestContext, storm: FreshStorm): Promise<number> => {
  const answer = await request.post(new URL("/rpc", storm.url).href, {
    data: listTerminals,
    headers: { "content-type": "application/ndjson", authorization: `Bearer ${ownerTokenIn(storm.data)}` }
  })
  const line = (await answer.text()).split("\n").find((each) => each.includes('"_tag":"Exit"')) ?? ""
  return Schema.decodeSync(TerminalsAnswer)(line).exit.value.length
}

Then("Storm runs exactly one terminal", async ({ request, fresh }) => {
  expect(await terminalCount(request, fresh)).toBe(1)
})
