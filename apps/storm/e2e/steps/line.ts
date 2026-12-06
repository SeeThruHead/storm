import { expect } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { Given, When } = createBdd(test)

Given("the line to the server can be cut", async ({ line }) => {
  expect(line).toBeDefined()
})

When("the line to the server is cut and comes back", async ({ page, line }) => {
  const again = page.waitForEvent("websocket", { predicate: (socket) => socket.url().endsWith("/rpc/ws") })
  await line.cut()
  await again
})
