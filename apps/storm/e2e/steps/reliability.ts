import { expect } from "@playwright/test"
import type { BrowserContext, Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"
import { openedAt } from "./shell.ts"

const { When, Then } = createBdd(test)

type Said = { readonly who: string; readonly text: string }

const readThread = async (page: Page): Promise<ReadonlyArray<Said>> =>
  page
    .getByRole("log", { name: "Messages" })
    .getByRole("article")
    .evaluateAll((articles) =>
      articles.map((article) => ({
        who: (article.getAttribute("aria-label") ?? "").replace(/^Message from /, ""),
        text: (article.querySelector(".msg-body")?.textContent ?? article.textContent ?? "").trim()
      }))
    )

const loads = (count: number): ReadonlyArray<string> => Array.from({ length: count }, (_, index) => `Load ${index + 1}`)

const remembered = new Map<Page, ReadonlyArray<Said>>()

const firstIndex = (thread: ReadonlyArray<Said>, who: string, text: string): number =>
  thread.findIndex((said) => said.who === who && said.text.endsWith(text))

const countOf = (thread: ReadonlyArray<Said>, who: string, text: string): number =>
  thread.filter((said) => said.who === who && said.text.endsWith(text)).length

const settledThread = async (page: Page, count: number): Promise<ReadonlyArray<Said>> => {
  await expect
    .poll(async () => (await readThread(page)).filter((said) => /Got it: Load \d+$/.test(said.text)).length, {
      timeout: 30_000
    })
    .toBeGreaterThanOrEqual(count)
  await page.waitForTimeout(1500)

  return readThread(page)
}

const isWellFormed = (thread: ReadonlyArray<Said>, count: number): ReadonlyArray<string> =>
  loads(count).flatMap((text) => {
    const mine = countOf(thread, "Shane", text)
    const replies = countOf(thread, "storm-pm", `Got it: ${text}`)
    const sent = firstIndex(thread, "Shane", text)
    const answered = firstIndex(thread, "storm-pm", `Got it: ${text}`)

    return [
      ...(mine === 1 ? [] : [`"${text}" shows ${mine} times`]),
      ...(replies === 1 ? [] : [`the reply to "${text}" shows ${replies} times`]),
      ...(answered > sent ? [] : [`the reply to "${text}" is above it`])
    ]
  })

const sentInOrder = (thread: ReadonlyArray<Said>, count: number): boolean => {
  const places = loads(count).map((text) => firstIndex(thread, "Shane", text))

  return places.every((place, index) => index === 0 || place > (places[index - 1] ?? Infinity))
}

Then(
  "the chat holds each of the {int} messages and replies exactly once, in the order sent",
  async ({ page }, count: number) => {
    const thread = await settledThread(page, count)
    expect(isWellFormed(thread, count)).toEqual([])
    expect(sentInOrder(thread, count), thread.map((said) => `${said.who}: ${said.text}`).join(" | ")).toBe(true)
    remembered.set(page, thread)
  }
)

When("I reload the page", async ({ page }) => {
  await page.reload()
})

When("I reload the page at once", async ({ page }) => {
  await page.reload()
})

Then("the chat reads exactly as it did before the reload", async ({ page }) => {
  const before = remembered.get(page) ?? []
  await expect.poll(async () => readThread(page), { timeout: 15_000 }).toEqual(before)
  await page.waitForTimeout(1500)
  expect(await readThread(page)).toEqual(before)
})

const otherTab = (context: BrowserContext, page: Page): Page => {
  const tab = context.pages().find((each) => each !== page)

  if (tab === undefined) throw new Error("no second tab is open")

  return tab
}

When("I open my own Storm in a second tab", async ({ context, fresh }) => {
  await openedAt(await context.newPage(), fresh.url)
})

Then("the second tab's chat reads exactly as the first", async ({ page, context }) => {
  const first = remembered.get(page) ?? []
  const second = otherTab(context, page)
  await expect.poll(async () => readThread(second), { timeout: 15_000 }).toEqual(first)
})

When("I send {int} numbered messages from the second tab", async ({ page, context }, count: number) => {
  const second = otherTab(context, page)
  const box = second.getByRole("textbox", { name: "Message" })
  await loads(count).reduce(
    (before, text) =>
      before.then(async () => {
        await box.focus()
        await second.keyboard.insertText(text)
        await second.keyboard.press("Enter")
      }),
    Promise.resolve()
  )
})
