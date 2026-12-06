import { type Page, expect } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { Given, When, Then } = createBdd(test)

const sameOrigin = (left: string, right: string): boolean => new URL(left).origin === new URL(right).origin

const followed = async (page: Page, url: string): Promise<void> => {
  if (sameOrigin(page.url(), url)) return
  await page.goto(url)
}

Given("Storm runs with a terminal holder", async ({ own }) => {
  expect(own.url).toMatch(/^http:/)
})

When("I open that Storm", async ({ page, own }) => {
  await page.goto(own.url)
  await expect(page.getByRole("navigation", { name: "Chats" })).toBeVisible()
})

When("the server restarts", async ({ page, own }) => {
  await own.restartServer()
  await followed(page, own.url)
})

When("a newer holder starts", async ({ own }) => {
  await own.startNewerHolder()
})

Then("the first holder exits", async ({ own }) => {
  await own.firstHolderExits()
})

When("the machine reboots", async ({ page, own }) => {
  await own.reboot()
  await followed(page, own.url)
})
