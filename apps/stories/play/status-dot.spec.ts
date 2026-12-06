import { expect, test } from "@playwright/test"

const spoken = [
  ["working", "working"],
  ["churning", "churning"],
  ["starting", "starting"],
  ["asleep", "asleep"],
  ["none", "not started"],
  ["unreachable", "unreachable"]
] as const

test("Status dot: every state is drawn and says its state to a screen reader", async ({ page }) => {
  await page.goto("/status-dot")
  await expect(page.getByRole("region")).toHaveCount(spoken.length)
  await Promise.all(
    spoken.map(async ([state, words]) => {
      const dot = page.getByRole("region", { name: state, exact: true }).locator(".dot")
      await expect(dot).toBeVisible()
      await expect(dot).toHaveText(words)
    })
  )
})
