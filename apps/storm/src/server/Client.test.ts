import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { knownBy, tokenCookie } from "@storm/framework/Identity.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { Layer, Redacted } from "effect"
import { HttpRouter } from "effect/http"
import * as Client from "./Client.ts"

const dist = mkdtempSync(`${tmpdir()}/storm-client-`)
const principals = knownBy([{ token: Redacted.make("owner-token"), actor: owner }])
const web = HttpRouter.toWebHandler(Client.routes(dist).pipe(Layer.provide(principals)), { disableLogger: true })

const get = (path: string) =>
  web.handler(new Request(`http://storm.test${path}`, { headers: { cookie: `${tokenCookie}=owner-token` } }))

const stranger = (path: string) => web.handler(new Request(`http://storm.test${path}`))

beforeAll(async () => {
  await Bun.write(`${dist}/index.html`, "<title>Storm</title>")
  await Bun.write(`${dist}/assets/app.js`, "console.log('app')")
})

afterAll(async () => {
  await web.dispose()
  rmSync(dist, { recursive: true, force: true })
})

describe("the built client", () => {
  it("serves a built asset as it is, to anyone, since it holds no data", async () => {
    const answer = await stranger("/assets/app.js")

    expect(answer.status).toBe(200)
    expect(await answer.text()).toBe("console.log('app')")
  })

  it("answers the root and any app path with the page, so client routes survive a reload", async () => {
    const root = await get("/")
    const deep = await get("/slices/storm")

    expect(root.headers.get("content-type")).toContain("text/html")
    expect(await root.text()).toBe("<title>Storm</title>")
    expect(await deep.text()).toBe("<title>Storm</title>")
  })

  it("tells a browser Storm doesn't know how to log in, instead of the page", async () => {
    const root = await stranger("/")

    const wrong = await web.handler(
      new Request("http://storm.test/slices/storm", { headers: { cookie: `${tokenCookie}=owner-tokem` } })
    )

    expect(root.status).toBe(401)
    expect(await root.text()).toBe(Client.unknownBrowser)
    expect(wrong.status).toBe(401)
  })

  it("never serves a file outside the built client", async () => {
    const answer = await get("/../../etc/passwd")

    expect(await answer.text()).toBe("<title>Storm</title>")
  })
})
