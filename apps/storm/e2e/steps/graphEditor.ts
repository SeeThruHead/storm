import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { createBdd } from "playwright-bdd"
import { test } from "./fixtures.ts"

const { When, Then } = createBdd(test)

const editor = (page: Page) => page.getByRole("complementary", { name: "Graph editor" })

const nodes = (page: Page) => editor(page).getByRole("listbox", { name: "Nodes" })

const node = (page: Page, name: string) =>
  nodes(page)
    .getByRole("option")
    .filter({ hasText: new RegExp(`^${name}`) })

When("I open the graph editor", async ({ page }) => {
  await page
    .getByRole("navigation", { name: "Pages" })
    .getByRole("button", { name: /^Graph/ })
    .click()
  await expect(nodes(page)).toBeVisible()
})

When(
  "I add an agent {string} to the {string} team as {string}",
  async ({ page }, name: string, team: string, role: string) => {
    await editor(page)
      .getByRole("button", { name: /^Add a node/ })
      .click()
    const form = editor(page).getByRole("form", { name: "Add a node" })
    await form.getByLabel("Kind").selectOption({ label: "agent" })
    await form.getByLabel("Name").pressSequentially(name)
    await form.getByLabel("Team").selectOption({ label: team })
    await form.getByLabel("Role").pressSequentially(role)
    await form.getByRole("button", { name: "Add", exact: true }).click()
    await expect(node(page, name)).toBeVisible()
  }
)

When("I connect {string} to {string} with {string}", async ({ page }, from: string, to: string, how: string) => {
  await editor(page)
    .getByRole("button", { name: /^Connect/ })
    .click()
  const form = editor(page).getByRole("form", { name: "Connect two nodes" })
  await form.getByLabel("From").selectOption(from)
  await form.getByLabel("How").selectOption({ label: how })
  await form.getByLabel("To").selectOption(to)
  await form.getByRole("button", { name: "Connect", exact: true }).click()
  await expect(editor(page).getByRole("status")).toHaveText(`Done: connected ${from} to ${to}`)
})

When("I pick {string} in the graph editor", async ({ page }, name: string) => {
  await node(page, name).click()
  await expect(node(page, name)).toHaveAttribute("aria-selected", "true")
})

When("I press {string} in the graph editor's node list", async ({ page }, key: string) => {
  await nodes(page).focus()
  await expect(nodes(page)).toBeFocused()
  await page.keyboard.press(key)
})

Then("I am asked first because {string}", async ({ page }, reason: string) => {
  await expect(page.getByRole("dialog", { name: "Remove this node?" }).getByText(reason, { exact: true })).toBeVisible()
})

When("I choose {string}", async ({ page }, choice: string) => {
  await page.getByRole("dialog").getByRole("button", { name: choice, exact: true }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
})

Then("the graph editor lists {string}", async ({ page }, name: string) => {
  await expect(node(page, name)).toBeVisible()
})

Then("the graph editor does not list {string}", async ({ page }, name: string) => {
  await expect(node(page, name)).toHaveCount(0)
})

Then("the team strip has a card for {string}", async ({ page }, name: string) => {
  await expect(
    page.getByRole("region", { name: "Agents" }).locator("button.card").filter({ hasText: name })
  ).toBeVisible()
})

Then("the graph has {string} talking to {string}", async ({ page }, from: string, to: string) => {
  await expect(editor(page).getByRole("status")).toHaveText(`Undone: removed ${to}`)
  await editor(page)
    .getByRole("button", { name: /^Connect/ })
    .click()
  const form = editor(page).getByRole("form", { name: "Connect two nodes" })
  await form.getByLabel("From").selectOption(from)
  await form.getByLabel("How").selectOption({ label: "talks to" })
  await form.getByLabel("To").selectOption(to)
  await form.getByRole("button", { name: "Connect", exact: true }).click()
  await expect(editor(page).getByRole("status")).toHaveText(`${from} already talks ${to}.`)
})
