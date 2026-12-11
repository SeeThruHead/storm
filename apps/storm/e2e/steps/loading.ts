import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"
import { openedAt } from "./shell.ts"

const { When, Then } = createBdd(test)

type Sample = {
  readonly at: number
  readonly texts: ReadonlyArray<string>
  readonly shift: number
  readonly busy: number
}

const chatMessages = '[aria-label="Messages"] article'

const watching = (selector: string) => {
  Reflect.set(window, "__samples", [])
  Reflect.set(window, "__shift", 0)
  new PerformanceObserver((list) => {
    Reflect.set(
      window,
      "__shift",
      list
        .getEntries()
        .filter((entry) => Reflect.get(entry, "hadRecentInput") !== true)
        .reduce((sum, entry) => sum + Number(Reflect.get(entry, "value") ?? 0), Number(Reflect.get(window, "__shift")))
    )
  }).observe({ type: "layout-shift", buffered: true })
  const started = performance.now()

  const tick = () => {
    const sample: Sample = {
      at: Math.round(performance.now() - started),
      texts: [...document.querySelectorAll(selector)].map((each) => each.textContent ?? ""),
      shift: Number(Reflect.get(window, "__shift")),
      busy: document.querySelectorAll('[aria-busy="true"], [role="progressbar"]').length
    }

    Reflect.set(window, "__samples", [...(Reflect.get(window, "__samples") ?? []), sample])

    if (performance.now() - started < 10000) requestAnimationFrame(tick)
  }

  requestAnimationFrame(tick)
}

const thread = (page: Page) => page.getByRole("log", { name: "Messages" })

type Watched = { readonly selector: string; readonly first: number; readonly before: ReadonlyArray<string> }

const watched = new Map<Page, Watched>()

const pages: Readonly<Record<string, { readonly selector: string; readonly first: number }>> = {
  Graph: { selector: ".live-graph .graph-node", first: Infinity },
  Timeline: { selector: ".tl-rows .tl-row", first: 30 }
}

const textsOf = (page: Page, selector: string = chatMessages): Promise<ReadonlyArray<string>> =>
  page.locator(selector).evaluateAll((found) => found.map((each) => each.textContent ?? ""))

const opened = async (page: Page, name: string): Promise<void> => {
  await page
    .getByRole("navigation", { name: "Pages" })
    .getByRole("button", { name: new RegExp(name) })
    .click()
}

When("I have the {string} page open with everything on it", async ({ page, fresh }, name: string) => {
  const shown = pages[name]

  if (shown === undefined) throw new Error(`no page called ${name}`)
  await openedAt(page, fresh.url)
  await opened(page, name)
  await expect(page.locator(shown.selector).first()).toBeVisible({ timeout: 10_000 })
  await page.waitForTimeout(1500)
  watched.set(page, { ...shown, before: await textsOf(page, shown.selector) })
})

When("I hard-refresh that page", async ({ page }) => {
  const seen = watched.get(page)

  if (seen === undefined) throw new Error("no page is open")
  await page.addInitScript(watching, seen.selector)
  await page.reload()
  await opened(page, Object.keys(pages).find((name) => pages[name]?.selector === seen.selector) ?? "")
  await page.waitForTimeout(3500)
})

When("I send {int} messages to storm-pm and each is answered", async ({ page, fresh, $testInfo }, count: number) => {
  $testInfo.setTimeout(120_000)
  await openedAt(page, fresh.url)
  const box = page.getByRole("textbox", { name: "Message" })
  await Array.from({ length: count }, (_, index) => index + 1).reduce(
    (done, index) =>
      done.then(async () => {
        await box.focus()
        await page.keyboard.insertText(`Message number ${index}`)
        await page.keyboard.press("Enter")
      }),
    Promise.resolve()
  )
  await expect(
    thread(page)
      .getByRole("article")
      .filter({ hasText: `Got it: Message number ${count}` })
  ).toBeVisible({ timeout: 30_000 })
  watched.set(page, { selector: chatMessages, first: Infinity, before: await textsOf(page) })
})

When("I hard-refresh the chat", async ({ page }) => {
  await page.addInitScript(watching, chatMessages)
  await page.reload()
  await page.waitForTimeout(3500)
})

When("I hard-refresh the chat over a slow link", async ({ page }) => {
  const link = await page.context().newCDPSession(page)
  await link.send("Network.enable")
  await link.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: 400_000,
    uploadThroughput: 200_000
  })
  await page.addInitScript(watching, chatMessages)
  await page.reload()
  await page.waitForTimeout(9500)
})

Then("every message appears in one step, in the order it had before, and nothing moves after", async ({ page }) => {
  const samples = await samplesOn(page)
  const before = watched.get(page)?.before ?? []
  const shown = samples.filter((sample) => sample.texts.length > 0)
  const changed = shown.filter((sample) => sample.texts.join("\n") !== before.join("\n"))

  expect(before.length).toBeGreaterThanOrEqual(200)
  expect(shown.length, "the chat never showed").toBeGreaterThan(0)
  expect(
    changed.map((sample) => `${sample.at}ms: ${sample.texts.length} of ${before.length}`),
    "frames that showed some of the chat, or showed it in another order"
  ).toEqual([])
})

const samplesOn = (page: Page): Promise<ReadonlyArray<Sample>> =>
  page.evaluate((): ReadonlyArray<Sample> => Reflect.get(window, "__samples") ?? [])

const settling = 500

const appearedTogether = async (page: Page, budget: number, least: number): Promise<void> => {
  const samples = await samplesOn(page)
  const seen = watched.get(page)
  const earlier = (seen?.before ?? []).slice(0, seen?.first ?? Infinity)
  const shown = samples.filter((sample) => sample.texts.length > 0)
  const first = shown[0]
  const missing = earlier.filter((text) => !(first?.texts ?? []).includes(text))

  expect(earlier.length).toBeGreaterThanOrEqual(least)
  expect(first?.at ?? Infinity).toBeLessThanOrEqual(budget)
  expect(missing.length, `missing from the first frame: ${missing.slice(0, 5).join(" | ")}`).toBe(0)
  const settled = shown.filter((sample) => sample.at <= (first?.at ?? 0) + settling).at(-1)
  expect((settled?.shift ?? 1) - (first?.shift ?? 0)).toBeLessThan(0.1)
  expect(shown.filter((sample) => sample.busy > 0)).toEqual([])
}

Then(
  "every message appears in one step within {int} ms, with no layout shift and nothing busy after",
  async ({ page }, budget: number) => appearedTogether(page, budget, 200)
)

Then(
  "everything it showed before appears in one step within {int} ms, with no layout shift and nothing busy after",
  async ({ page }, budget: number) => appearedTogether(page, budget, 1)
)
