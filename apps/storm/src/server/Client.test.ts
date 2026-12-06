import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { HttpRouter } from "effect/http"
import * as Client from "./Client.ts"

const dist = mkdtempSync(`${tmpdir()}/storm-client-`)
const web = HttpRouter.toWebHandler(Client.routes(dist), { disableLogger: true })

const get = (path: string) => web.handler(new Request(`http://storm.test${path}`))

beforeAll(async () => {
  await Bun.write(`${dist}/index.html`, "<title>Storm</title>")
  await Bun.write(`${dist}/assets/app.js`, "console.log('app')")
})

afterAll(async () => {
  await web.dispose()
  rmSync(dist, { recursive: true, force: true })
})

describe("the built client", () => {
  it("serves a built asset as it is", async () => {
    const answer = await get("/assets/app.js")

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

  it("never serves a file outside the built client", async () => {
    const answer = await get("/../../etc/passwd")

    expect(await answer.text()).toBe("<title>Storm</title>")
  })
})
