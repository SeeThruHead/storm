import { expect } from "@playwright/test"
import type { Page, WebSocketRoute } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { Given, When, Then } = createBdd(test)

type Held = {
  readonly release: () => void
  readonly starts: () => number
}

const held = new WeakMap<Page, Held>()

const holding = (socket: WebSocketRoute): Held => {
  const state = { opened: new Set<"open">(), waiting: new Set<string | Buffer>(), starts: new Set<string>() }
  const server = socket.connectToServer()
  socket.onMessage((message) => {
    const text = typeof message === "string" ? message : message.toString("utf8")

    if (text.includes('"StartTerminal"')) state.starts.add(`${state.starts.size}:${text}`)
    server.send(message)
  })
  server.onMessage((message) => {
    if (state.opened.size > 0) return socket.send(message)
    state.waiting.add(message)
  })

  return {
    release: () => {
      state.opened.add("open")
      state.waiting.forEach((message) => socket.send(message))
      state.waiting.clear()
    },
    starts: () => state.starts.size
  }
}

Given("the page reloads with the server's answers held back", async ({ page }) => {
  await page.routeWebSocket(/\/rpc\/ws$/, (socket) => {
    held.set(page, holding(socket))
  })
  await page.reload()
  await expect(page.locator(".storm")).toBeAttached()
  await expect.poll(() => held.has(page)).toBe(true)
})

const heldFor = (page: Page): Held => {
  const found = held.get(page)

  if (found === undefined) throw new Error("The server's answers are not being held.")

  return found
}

Then("I see the status {string}", async ({ page }, text: string) => {
  await expect(page.getByRole("status").filter({ hasText: text })).toBeVisible()
})

When("the server's answers are let through", ({ page }) => {
  heldFor(page).release()
})

Then("exactly one terminal was started", async ({ page }) => {
  await expect.poll(() => heldFor(page).starts()).toBe(1)
  await page.waitForTimeout(500)
  expect(heldFor(page).starts()).toBe(1)
})

Then("the status is gone", async ({ page }) => {
  await expect(page.locator(".press-waiting")).toHaveCount(0)
})
