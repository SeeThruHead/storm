import { once } from "node:events"
import { readFileSync } from "node:fs"
import { writeFile } from "node:fs/promises"
import { createServer } from "node:net"
import { join } from "node:path"
import type {
  APIRequestContext,
  BrowserContext,
  ConsoleMessage,
  TestInfo,
  WebError,
  WebSocketRoute
} from "@playwright/test"
import { Option, Schema } from "effect"
import { test as base } from "playwright-bdd"
import { notJudgedTag, timingsIn, timingsSaved } from "../budgets.ts"
import { type FreshStorm, type OwnStorm, freshStorm, ownStorm, sharedDataFor } from "../ownStorm.ts"
import { realBackend } from "../realBackend.ts"

type Line = {
  readonly cut: () => Promise<void>
  readonly down: () => Promise<void>
  readonly up: () => void
}

type Said = { readonly at: number; readonly kind: string; readonly text: string; readonly where: string }

const lineOf = (said: Said): string =>
  `${said.at.toFixed(0).padStart(7)} ms ${said.kind.padEnd(7)} ${said.text}${said.where}`

const placeOf = (message: ConsoleMessage): string => {
  const { url, lineNumber } = message.location()
  return url === "" ? "" : ` (${url}:${lineNumber})`
}

const saidIn = (message: ConsoleMessage, at: number): Said => ({
  at,
  kind: message.type(),
  text: message.text(),
  where: placeOf(message)
})

const thrownIn = (error: WebError, at: number): Said => ({ at, kind: "thrown", text: String(error.error()), where: "" })

const attemptFailed = (testInfo: TestInfo): boolean => testInfo.status !== "passed" && testInfo.status !== "skipped"

const consoleKept = async (testInfo: TestInfo, said: ReadonlyArray<Said>): Promise<void> => {
  if (!attemptFailed(testInfo)) return
  const body = said.map(lineOf).join("\n")
  await writeFile(testInfo.outputPath("console.log"), `${body}\n`)
  await testInfo.attach("console", { body, contentType: "text/plain" })
}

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

type Stoppable = {
  readonly url: string
  readonly data: string
  readonly output: () => string
  readonly stop: () => Promise<void>
}

const serverOutputKept = async (testInfo: TestInfo, storm: Stoppable): Promise<void> => {
  if (!attemptFailed(testInfo)) return
  await writeFile(testInfo.outputPath("server.log"), storm.output())
}

const stoppedWithSamples = async (
  storm: Stoppable,
  request: APIRequestContext,
  judged: boolean,
  testInfo: TestInfo
): Promise<void> => {
  const name = `the Storm of "${testInfo.title}"`
  const out = join(timingsIn(testInfo.project.outputDir), `${testInfo.testId}.json`)
  const saved = !judged || timingsSaved(name, storm.url, storm.data, out)
  await storm.stop()
  await serverOutputKept(testInfo, storm)
  await request.dispose()
  if (!saved) throw new Error(`the timings of ${name} could not be read`)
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

const pagesClosed = (context: BrowserContext): Promise<ReadonlyArray<void>> =>
  Promise.all(context.pages().map((page) => page.close()))

export const test = base.extend<{
  devPort: number
  fresh: FreshStorm
  heard: Heard
  judged: boolean
  line: Line
  own: OwnStorm
  real: OwnStorm
}>({
  judged: async ({ $tags }, use) => {
    await use(!$tags.includes(notJudgedTag))
  },
  context: async ({ context, baseURL }, use, testInfo) => {
    const said = new Set<Said>()
    const started = performance.now()
    context.on("console", (message) => said.add(saidIn(message, performance.now() - started)))
    context.on("weberror", (error) => said.add(thrownIn(error, performance.now() - started)))
    await loggedIn(context, sharedData(baseURL), baseURL ?? "")
    await use(context)
    await consoleKept(testInfo, [...said])
  },
  fresh: async ({ request, context, judged }, use, testInfo) => {
    const storm = await freshStorm(request)
    await loggedIn(context, storm.data, storm.url)
    await use(storm)
    await pagesClosed(context)
    await stoppedWithSamples(storm, request, judged, testInfo)
  },
  real: async ({ request, context, judged }, use, testInfo) => {
    const storm = await ownStorm(request, "held", realBackend())
    await loggedIn(context, storm.data, storm.url)
    await use(storm)
    await stoppedWithSamples(storm, request, judged, testInfo)
  },
  own: async ({ request, context, judged }, use, testInfo) => {
    const storm = await ownStorm(request, "held")
    await loggedIn(context, storm.data, storm.url)
    await use(storm)
    await pagesClosed(context)
    await stoppedWithSamples(storm, request, judged, testInfo)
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
    const lineDown = new Set<"down">()
    const closeAll = () =>
      Promise.all([...open].map((socket) => socket.close({ code: 1006, reason: "the line was cut" })))
    await page.routeWebSocket(/\/rpc\/ws$/, async (socket) => {
      if (lineDown.has("down")) return socket.close({ code: 1006, reason: "the line is down" })
      socket.connectToServer()
      open.add(socket)
      socket.onClose(() => open.delete(socket))
    })
    await use({
      cut: async () => {
        await closeAll()
      },
      down: async () => {
        lineDown.add("down")
        await closeAll()
      },
      up: () => {
        lineDown.delete("down")
      }
    })
  }
})
