import { spawnSync } from "node:child_process"
import { expect } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"
import { openedAt } from "./shell.ts"

const { Given, When, Then } = createBdd(test)

const unknownBrowser = "Storm doesn't know this browser yet."

const inboxCall = '{"_tag":"Request","id":"1","tag":"ListInbox","payload":null,"headers":[]}\n'

const linkFor = (data: string, url: string): string => {
  const run = spawnSync("bun", ["src/main.ts", "login", "--print", "--url", url.replace(/\/$/, "")], {
    env: { ...process.env, STORM_DATA_DIR: data },
    encoding: "utf8",
    timeout: 20_000
  })

  expect(run.status, run.stderr).toBe(0)

  return run.stdout.trim()
}

const links = new Map<string, string>()

const seconds = new Map<string, { readonly status: number; readonly text: string; readonly cookies: number }>()

Given("a Storm that assumes its owner is running", async ({ assumed }) => {
  expect(assumed.url).toMatch(/^http:/)
})

When("I open the Storm that assumes its owner", async ({ page, assumed }) => {
  await openedAt(page, assumed.url)
})

Then("no call it makes is refused as unidentified", async ({ page }) => {
  await expect(page.getByText(unknownBrowser)).toHaveCount(0)
  expect(await page.context().cookies()).toEqual([])
})

Given("the browser carries no credential", async ({ context }) => {
  await context.clearCookies()
})

When("I open Storm without logging in", async ({ page }) => {
  await page.goto("/")
})

Then("the page says Storm doesn't know this browser and how to log in", async ({ page }) => {
  await expect(page.getByText(unknownBrowser)).toBeVisible()
  await expect(page.getByText("bun run --cwd apps/storm login")).toBeVisible()
})

Then("a call for the inbox with no token is refused as unidentified", async ({ playwright, baseURL }) => {
  const stranger = await playwright.request.newContext({ baseURL: baseURL ?? "" })
  const answer = await stranger.post("/rpc", { data: inboxCall, headers: { "content-type": "application/ndjson" } })
  const body = await answer.text()
  await stranger.dispose()

  expect(body).toContain("Unidentified")
  expect(body).not.toContain('"_tag":"Success"')
})

When("I follow the link the login command prints for my own Storm", async ({ page, fresh }) => {
  const link = linkFor(fresh.data, fresh.url)
  links.set(fresh.url, link)
  expect(link).toMatch(/\/login\?code=[0-9a-f]{64}$/)
  await page.goto(link)
})

Then("my own Storm opens as Shane", async ({ page, fresh }) => {
  await openedAt(page, fresh.url)
  const cookies = await page.context().cookies(fresh.url)
  expect(cookies.find((cookie) => cookie.name === "storm_token")?.httpOnly).toBe(true)
})

When("a second browser follows the same link", async ({ browser, fresh }) => {
  const second = await browser.newContext()
  const tab = await second.newPage()
  const answer = await tab.goto(links.get(fresh.url) ?? "")
  seconds.set(fresh.url, {
    status: answer?.status() ?? 0,
    text: await tab.locator("body").innerText(),
    cookies: (await second.cookies()).length
  })
  await second.close()
})

Then("the second browser gets the refusal page and no cookie", async ({ fresh }) => {
  expect(seconds.get(fresh.url)).toEqual({
    status: 403,
    text: "That login link doesn't work. Run the login command again for a new one.",
    cookies: 0
  })
})
