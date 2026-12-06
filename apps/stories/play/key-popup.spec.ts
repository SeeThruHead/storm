import { expect, test } from "@playwright/test"
import { cutTexts } from "./audit.ts"

const sizes = [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 }
] as const

sizes.forEach((size) => {
  test(`Key popup, ${size.name}: every key's label reads in full`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.goto("/key-popup")
    const popup = page.getByRole("dialog", { name: "Ctrl+A keys" })
    await expect(popup.getByRole("button", { name: "t the agent's terminals" })).toBeVisible()
    expect(await cutTexts(page, '[role="dialog"] button > span')).toStrictEqual([])
  })
})
