import { expect } from "@playwright/test"
import type { Page } from "@playwright/test"
import { Option, Schema } from "effect"
import { createBdd } from "playwright-bdd"
import { backendPath } from "../../src/server/Traces.ts"
import { test } from "./fixtures.ts"

const { When, Then } = createBdd(test)

const inspectorFrame = (page: Page) => page.locator("iframe[data-effect-ui-devtools]")

const inspector = (page: Page) => page.frameLocator("iframe[data-effect-ui-devtools]")

const spansPath = `${backendPath}/spans`

Then("the Effect UI inspector is hidden", async ({ page }) => {
  await expect(inspectorFrame(page)).toBeAttached()
  await expect(inspectorFrame(page)).toBeHidden()
})

Then("the Effect UI inspector is shown", async ({ page }) => {
  await expect(inspectorFrame(page)).toBeVisible()
})

When("I open the Effect UI inspector", async ({ page }) => {
  await inspector(page).getByRole("button", { name: "Open the Effect UI inspector" }).click()
})

Then("its timeline holds a {string} message", async ({ page }, tag: string) => {
  await expect(inspector(page).getByLabel("Timeline, newest first")).toContainText(tag)
})

Then("{string} is nowhere in the inspector", async ({ page }, value: string) => {
  await expect(inspector(page).locator("body")).not.toContainText(value)
  expect(await inspector(page).locator("html").innerHTML()).not.toContain(value)
})

const spansText = async (url: string, fetch: (url: string) => Promise<string>, holding: string) => {
  await expect.poll(async () => (await fetch(url)).includes(holding)).toBe(true)

  return fetch(url)
}

Then(
  "the server's spans hold the {string} call but not {string}",
  async ({ page, fresh }, call: string, value: string) => {
    const text = await spansText(
      new URL(spansPath, fresh.url).href,
      (url) => page.request.get(url).then((answer) => answer.text()),
      call
    )

    expect(text).not.toContain(value)
  }
)

When(
  "a request reaches the server carrying the token {string} in a cookie, a header and the query",
  async ({ page, fresh }, token: string) => {
    const answer = await page.request.get(new URL(`/?token=${token}`, fresh.url).href, {
      headers: { authorization: `Bearer ${token}`, cookie: `storm_token=${token}` }
    })

    expect(answer.status()).toBe(401)
  }
)

Then(
  "the server's spans hold the {string} request but not {string}",
  async ({ page, fresh }, method: string, token: string) => {
    const text = await spansText(
      new URL(spansPath, fresh.url).href,
      (url) => page.request.get(url).then((answer) => answer.text()),
      `"http.request.method":"${method}"`
    )

    expect(text).not.toContain(token)
  }
)

const RequestFrame = Schema.fromJsonString(
  Schema.TaggedStruct("Request", { tag: Schema.String, traceId: Schema.String, spanId: Schema.String })
)

type RequestFrame = typeof RequestFrame.Type

const requestsIn = (payload: string | Buffer): ReadonlyArray<RequestFrame> =>
  String(payload)
    .split("\n")
    .flatMap((line) => Option.toArray(Schema.decodeOption(RequestFrame)(line)))

const requestNamed = (payload: string | Buffer, tag: string) => requestsIn(payload).find((frame) => frame.tag === tag)

const SpanRecords = Schema.fromJsonString(
  Schema.Array(
    Schema.Struct({ name: Schema.String, spanId: Schema.String, parentSpanId: Schema.NullOr(Schema.String) })
  )
)

const serverSpansOf = async (page: Page, url: string) =>
  Schema.decodeSync(SpanRecords)(await page.request.get(url).then((answer) => answer.text()))

const catchRequest = async ({
  page,
  tag,
  send
}: {
  readonly page: Page
  readonly tag: string
  readonly send: () => Promise<void>
}) => {
  const socket = page.waitForEvent("websocket")
  await page.reload()
  const opened = await socket
  const frame = opened.waitForEvent("framesent", { predicate: (sent) => requestNamed(sent.payload, tag) !== undefined })
  await send()

  return Option.getOrThrow(Option.fromNullishOr(requestNamed((await frame).payload, tag)))
}

Then(
  "sending {string} is one trace from the page's {string} request through the server's {string} and {string}",
  async ({ page, fresh }, text: string, request: string, received: string, handled: string) => {
    const box = page.getByRole("textbox", { name: "Message" })

    const sent = await catchRequest({
      page,
      tag: request,
      send: async () => {
        await box.pressSequentially(text)
        await box.press("Enter")
      }
    })

    const url = new URL(`${spansPath}/${sent.traceId}`, fresh.url).href

    await expect
      .poll(async () => (await serverSpansOf(page, url)).map((span) => span.name))
      .toEqual(expect.arrayContaining([received, handled]))

    const spans = await serverSpansOf(page, url)
    expect(spans.find((span) => span.name === received)?.parentSpanId).toBe(sent.spanId)
  }
)
