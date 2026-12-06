import { once } from "node:events"
import { readFileSync } from "node:fs"
import { createServer } from "node:net"
import { join } from "node:path"
import type { BrowserContext, WebSocketRoute } from "@playwright/test"
import { Option, Schema } from "effect"
import { test as base } from "playwright-bdd"
import { type FreshStorm, type OwnStorm, freshStorm, ownStorm, sharedDataFor } from "../ownStorm.ts"

type Line = { readonly cut: () => Promise<void> }

const tokenCookie = "storm_token"

export const ownerTokenIn = (data: string): string =>
  readFileSync(join(data, "secrets", "shane", "storm-token"), "utf8")

export const loggedIn = (context: BrowserContext, data: string, url: string): Promise<void> =>
  context.addCookies([{ name: tokenCookie, value: ownerTokenIn(data), url, httpOnly: true, sameSite: "Strict" }])

const sharedData = (baseURL: string | undefined): string => sharedDataFor(Number(new URL(baseURL ?? "").port))

const freePort = async (): Promise<number> => {
  const server = createServer().listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  server.close()
  await once(server, "close")
  if (address === null || typeof address === "string") throw new Error("the OS gave no port")
  return address.port
}

type Heard = { readonly output: () => Buffer }

const Output = Schema.TaggedStruct("Output", { bytes: Schema.String })

const Chunk = Schema.fromJsonString(Schema.TaggedStruct("Chunk", { values: Schema.Array(Schema.Unknown) }))

const outputOf = (value: unknown): ReadonlyArray<Buffer> =>
  Option.match(Schema.decodeUnknownOption(Output)(value), {
    onNone: () => [],
    onSome: (output) => [Buffer.from(output.bytes, "base64")]
  })

const outputIn = (line: string): ReadonlyArray<Buffer> =>
  Option.match(Schema.decodeOption(Chunk)(line), {
    onNone: () => [],
    onSome: (chunk) => chunk.values.flatMap(outputOf)
  })

const outputInFrame = (payload: string | Buffer): ReadonlyArray<Buffer> =>
  String(payload)
    .split("\n")
    .filter((line) => line.trim() !== "")
    .flatMap(outputIn)

export const test = base.extend<{ devPort: number; fresh: FreshStorm; heard: Heard; line: Line; own: OwnStorm }>({
  context: async ({ context, baseURL }, use) => {
    await loggedIn(context, sharedData(baseURL), baseURL ?? "")
    await use(context)
  },
  fresh: async ({ request, context }, use) => {
    const storm = await freshStorm(request, await freePort())
    await loggedIn(context, storm.data, storm.url)
    await use(storm)
    await storm.stop()
    await request.dispose()
  },
  own: async ({ request, context }, use) => {
    const storm = await ownStorm(request, await freePort(), "held")
    await loggedIn(context, storm.data, storm.url)
    await use(storm)
    await storm.stop()
    await request.dispose()
  },
  devPort: async ({ request }, use) => {
    await use(await freePort())
    await request.dispose()
  },
  heard: async ({ page }, use) => {
    const frames = new Set<ReadonlyArray<Buffer>>()
    page.on("websocket", (socket) => {
      socket.on("framereceived", (frame) => frames.add(outputInFrame(frame.payload)))
    })
    await use({ output: () => Buffer.concat([...frames].flat()) })
  },
  line: async ({ page }, use) => {
    const open = new Set<WebSocketRoute>()
    await page.routeWebSocket(/\/rpc\/ws$/, (socket) => {
      socket.connectToServer()
      open.add(socket)
      socket.onClose(() => open.delete(socket))
    })
    await use({
      cut: async () => {
        await Promise.all([...open].map((socket) => socket.close({ code: 1006, reason: "the line was cut" })))
      }
    })
  }
})
