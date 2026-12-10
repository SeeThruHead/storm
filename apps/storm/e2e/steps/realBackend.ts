import { type Page, expect } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"
import { openedAt } from "./shell.ts"
import { budgets } from "@storm/framework/Figures.ts"
import { spansOf, turnEnded } from "../spans.ts"
import { ownerTokenIn } from "./fixtures.ts"

const { Given, When, Then } = createBdd(test)

const sameOrigin = (left: string, right: string): boolean => new URL(left).origin === new URL(right).origin

const followed = async (page: Page, url: string): Promise<void> => {
  if (sameOrigin(page.url(), url)) return
  await page.goto(url)
}

Given("a Storm on the real backend is running", async ({ real }) => {
  expect(real.url).toMatch(/^http:/)
})

When("I open the Storm on the real backend", async ({ page, real }) => {
  await openedAt(page, real.url)
})

When("the real Storm's server restarts", async ({ page, real }) => {
  await real.restartServer()
  await followed(page, real.url)
})

Then("{string} asks me {string}", async ({ page }, node: string, question: string) => {
  await expect(page.getByRole("region", { name: `Question from ${node}` }).first()).toContainText(question, {
    timeout: budgets.turn
  })
})

When("I answer {string} to {string}", async ({ page }, answer: string, node: string) => {
  await page
    .getByRole("region", { name: `Question from ${node}` })
    .first()
    .getByRole("button", { name: answer })
    .click()
})

Then("{string} has finished its turn", async ({ request, real }, node: string) => {
  await expect
    .poll(async () => turnEnded(await spansOf(request, real.url, ownerTokenIn(real.data)), node), {
      timeout: budgets.turn
    })
    .toBe(true)
})
