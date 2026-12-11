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
import { Option, Predicate, Schema } from "effect"
import { test as base } from "playwright-bdd"
import { notJudgedTag, timingsIn, timingsSaved } from "../budgets.ts"
import { type StormOfItsOwn, secondStormRefused, sharedStormRefused } from "../oneStorm.ts"
import { seededEvents } from "../seeded.ts"
import { type FreshStorm, type OwnStorm, freshStorm, ownStorm, sharedDataFor } from "../ownStorm.ts"
import { realBackend } from "../realBackend.ts"
import { spansText } from "../spans.ts"

type Line = {
  readonly cut: () => Promise<void>
  readonly down: () => Promise<void>
  readonly up: () => void
  readonly losesAnswerTo: (tag: string) => void
  readonly holdsAnswerTo: (tag: string) => void
  readonly answerHeld: Promise<void>
  readonly refuses: (tag: string) => void
}

type Fault = "lost" | "held" | "refused"

const WireLine = Schema.fromJsonString(
  Schema.Struct({
    _tag: Schema.String,
    tag: Schema.optionalKey(Schema.String),
    id: Schema.optionalKey(Schema.Union([Schema.String, Schema.Finite])),
    requestId: Schema.optionalKey(Schema.Union([Schema.String, Schema.Finite]))
  })
)

const textLinesOf = (message: string | Buffer): ReadonlyArray<string> =>
  String(message)
    .split("\n")
    .filter((line) => line.trim() !== "")

const wireLinesIn = (message: string | Buffer) =>
  textLinesOf(message).flatMap((line) => Option.toArray(Schema.decodeOption(WireLine)(line)))

type Faulted = { readonly text: string; readonly tag: string; readonly id: string | number; readonly fault: Fault }

const faultedRequest =
  (faults: ReadonlyMap<string, Fault>) =>
  (text: string): ReadonlyArray<Faulted> =>
    Option.toArray(Schema.decodeOption(WireLine)(text)).flatMap(({ _tag, tag = "", id = "" }) => {
      const fault = faults.get(tag)

      return _tag === "Request" && fault !== undefined ? [{ text, tag, id, fault }] : []
    })

const faultAnswered = (message: string | Buffer, awaited: ReadonlyMap<string, Fault>): Fault | undefined =>
  wireLinesIn(message)
    .filter((line): boolean => Predicate.isTagged(line, "Exit"))
    .map((line) => awaited.get(String(line.requestId)))
    .find((fault) => fault !== undefined)

const Refusal = Schema.fromJsonString(
  Schema.TaggedStruct("Exit", {
    requestId: Schema.Union([Schema.String, Schema.Finite]),
    exit: Schema.TaggedStruct("Failure", {
      cause: Schema.Tuple([
        Schema.TaggedStruct("Fail", {
          error: Schema.TaggedStruct("Undelivered", { to: Schema.String, reason: Schema.String })
        })
      ])
    })
  })
)

const refusalOf = (requestId: string | number): string =>
  `${Schema.encodeSync(Refusal)({
    _tag: "Exit",
    requestId,
    exit: {
      _tag: "Failure",
      cause: [{ _tag: "Fail", error: { _tag: "Undelivered", to: "storm-pm", reason: "the line refused it" } }]
    }
  })}\n`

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

const loggedInto = new WeakMap<BrowserContext, StormOfItsOwn>()

const onlyStormOfItsOwn = (context: BrowserContext, which: StormOfItsOwn, testInfo: TestInfo): void => {
  const first = loggedInto.get(context)

  if (first !== undefined) throw secondStormRefused(readFileSync(testInfo.file, "utf8"), testInfo.line, first, which)
  loggedInto.set(context, which)
}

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

const spansKept = async (testInfo: TestInfo, storm: Stoppable, request: APIRequestContext): Promise<void> => {
  if (!attemptFailed(testInfo)) return

  const spans = await spansText(request, storm.url, ownerTokenIn(storm.data)).catch(
    (error: unknown) => `the spans could not be read: ${String(error)}`
  )

  await writeFile(testInfo.outputPath("spans.json"), `${spans}\n`)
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
  await spansKept(testInfo, storm, request)
  await storm.stop()
  await serverOutputKept(testInfo, storm)
  await request.dispose()

  if (!saved) throw new Error(`the timings of ${name} could not be read`)
}

type OfItsOwnNeeds = {
  readonly request: APIRequestContext
  readonly context: BrowserContext
  readonly judged: boolean
  readonly baseURL: string | undefined
  readonly $bddContext: { readonly step: { readonly title: string } }
}

const isOriginOf =
  (baseURL: string | undefined) =>
  (url: URL): boolean =>
    baseURL !== undefined && url.origin === new URL(baseURL).origin

const ofItsOwn = async <S extends Stoppable>(
  storm: { readonly which: StormOfItsOwn; readonly start: () => Promise<S> },
  { request, context, judged, baseURL, $bddContext }: OfItsOwnNeeds,
  use: (started: S) => Promise<void>,
  testInfo: TestInfo
): Promise<void> => {
  onlyStormOfItsOwn(context, storm.which, testInfo)
  const started = await storm.start()
  await loggedIn(context, started.data, started.url)
  const refused = new Set<Error>()
  await context.route(isOriginOf(baseURL), (route) => {
    const refusal = sharedStormRefused($bddContext.step.title, storm.which, route.request().url())
    refused.add(refusal)

    return route.fulfill({ status: 409, contentType: "text/plain", body: refusal.message })
  })
  await use(started)
  await pagesClosed(context)
  await stoppedWithSamples(started, request, judged, testInfo)
  const [first] = refused

  if (first !== undefined) throw first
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
  seeded: OwnStorm
  assumed: OwnStorm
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
  fresh: async ({ request, context, judged, baseURL, $bddContext }, use, testInfo) => {
    await ofItsOwn(
      { which: "fresh", start: () => freshStorm(request) },
      { request, context, judged, baseURL, $bddContext },
      use,
      testInfo
    )
  },
  real: async ({ request, context, judged, baseURL, $bddContext }, use, testInfo) => {
    await ofItsOwn(
      { which: "real", start: () => ownStorm(request, "held", realBackend) },
      { request, context, judged, baseURL, $bddContext },
      use,
      testInfo
    )
  },
  seeded: async ({ request, context, judged, baseURL, $bddContext }, use, testInfo) => {
    await ofItsOwn(
      {
        which: "seeded",
        start: () => ownStorm(request, "in-process", () => ({ STORM_SEED_FACTS: String(seededEvents) }))
      },
      { request, context, judged, baseURL, $bddContext },
      use,
      testInfo
    )
  },
  assumed: async ({ request, context, judged, baseURL, $bddContext }, use, testInfo) => {
    await ofItsOwn(
      { which: "assumed", start: () => ownStorm(request, "in-process", () => ({ STORM_OWNER_ALWAYS: "true" })) },
      { request, context, judged, baseURL, $bddContext },
      use,
      testInfo
    )
  },
  own: async ({ request, context, judged, baseURL, $bddContext }, use, testInfo) => {
    await ofItsOwn(
      { which: "own", start: () => ownStorm(request, "held") },
      { request, context, judged, baseURL, $bddContext },
      use,
      testInfo
    )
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
    const faults = new Map<string, Fault>()
    const held = Promise.withResolvers<void>()

    const closeAll = () =>
      Promise.all([...open].map((socket) => socket.close({ code: 1006, reason: "the line was cut" })))

    await page.routeWebSocket(/\/rpc\/ws$/, async (socket) => {
      if (lineDown.has("down")) return socket.close({ code: 1006, reason: "the line is down" })
      const server = socket.connectToServer()
      const awaited = new Map<string, Fault>()
      open.add(socket)
      socket.onClose(() => open.delete(socket))
      socket.onMessage((message) => {
        const faulted = textLinesOf(message).flatMap(faultedRequest(faults))
        faulted.forEach(({ tag }) => faults.delete(tag))
        faulted.filter(({ fault }) => fault !== "refused").forEach(({ id, fault }) => awaited.set(String(id), fault))
        const refused = faulted.filter(({ fault }) => fault === "refused")

        if (refused.length === 0) return server.send(message)
        const forwarded = textLinesOf(message).filter((text) => !refused.some((each) => each.text === text))

        if (forwarded.length > 0) server.send(forwarded.map((text) => `${text}\n`).join(""))

        return refused.forEach(({ id }) => socket.send(refusalOf(id)))
      })
      server.onMessage((message) => {
        const fault = faultAnswered(message, awaited)

        if (fault === undefined) return socket.send(message)
        awaited.clear()

        if (fault === "held") return held.resolve()

        return socket.close({ code: 1006, reason: "the answer was lost" })
      })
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
      },
      losesAnswerTo: (tag) => {
        faults.set(tag, "lost")
      },
      holdsAnswerTo: (tag) => {
        faults.set(tag, "held")
      },
      answerHeld: held.promise,
      refuses: (tag) => {
        faults.set(tag, "refused")
      }
    })
  }
})
