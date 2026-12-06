import { chromium } from "@playwright/test"
import type { Browser } from "@playwright/test"
import { BunRuntime, BunServices } from "@effect/platform-bun"
import { Config, Effect, FileSystem, Path, Schedule, Schema } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

class Failed extends Schema.TaggedError<Failed, { readonly brand: unique symbol }>()("Failed", {
  why: Schema.String
}) {}

const attempt = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new Failed({ why: String(cause) }) })

type View = "svg" | "thoth"
type Size = "fake" | "bench"

const Sweep = Schema.Struct({
  frames: Schema.Int,
  p50: Schema.Finite,
  p95: Schema.Finite,
  max: Schema.Finite,
  slow: Schema.Int
})
type Sweep = typeof Sweep.Type

const Result = Schema.Struct({
  view: Schema.String,
  size: Schema.String,
  openMs: Schema.Finite,
  nodes: Schema.Int,
  sweep: Sweep,
  thothFrameMs: Schema.NullOr(Schema.String),
  renderer: Schema.NullOr(Schema.String),
  box: Schema.String
})
type Result = typeof Result.Type

const Report = Schema.Struct({
  label: Schema.String,
  gpu: Schema.String,
  args: Schema.Array(Schema.String),
  results: Schema.Array(Result)
})

const encodeReport = Schema.encodeEffect(Schema.fromJsonString(Report))

const runs = 3

const percentile = (sorted: ReadonlyArray<number>, at: number): number =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * at))] ?? 0

const summary = (deltas: ReadonlyArray<number>): Sweep => {
  const sorted = deltas.toSorted((left, right) => left - right)
  return {
    frames: deltas.length,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    max: sorted.at(-1) ?? 0,
    slow: deltas.filter((delta) => delta > 1000 / 60 + 1).length
  }
}

const readySelector = (view: View): string =>
  view === "svg" ? ".live-graph-canvas .graph-node" : ".thoth-host[data-frame-ms]"

const measured = Effect.fn("Spike.measured")(function* (
  browser: Browser,
  url: string,
  token: string,
  extra: string,
  view: View,
  size: Size
) {
  const context = yield* attempt(() => browser.newContext({ viewport: { width: 1440, height: 900 } }))
  yield* attempt(() =>
    context.addCookies([{ name: "storm_token", value: token, url, httpOnly: true, sameSite: "Strict" }])
  )
  const page = yield* attempt(() => context.newPage())
  const search = `${size === "bench" ? `?view=${view}&bench` : `?view=${view}`}${extra}`
  yield* attempt(() => page.goto(`${url}${search}`))
  const graphButton = page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: /Graph/ })
  yield* attempt(() => graphButton.click())
  const opened = performance.now()
  yield* attempt(() => page.locator(readySelector(view)).first().waitFor({ timeout: 120_000 }))
  yield* attempt(() =>
    page.waitForFunction(() => document.querySelector(".thoth-host, .live-graph-canvas") !== null, null, {
      polling: "raf"
    })
  )
  const openMs = performance.now() - opened
  const nodes = yield* attempt(() =>
    view === "svg"
      ? page.locator(".live-graph-canvas .graph-node").count()
      : page.locator(".thoth-host").getAttribute("data-nodes").then(Number)
  )
  yield* attempt(() =>
    page.evaluate((kind) => window.dispatchEvent(new CustomEvent("spike-sweep", { detail: kind })), view)
  )
  yield* attempt(() => page.locator("body[data-sweep]").waitFor({ state: "attached", timeout: 60_000 }))
  const sweep = yield* attempt(() => page.locator("body").getAttribute("data-sweep"))
  const thothFrameMs =
    view === "thoth" ? yield* attempt(() => page.locator(".thoth-host").getAttribute("data-frame-ms")) : null
  const renderer =
    view === "thoth" ? yield* attempt(() => page.locator(".thoth-host").getAttribute("data-renderer")) : null
  const shape = yield* attempt(() =>
    page
      .locator(view === "svg" ? ".live-graph" : ".thoth-host")
      .first()
      .boundingBox()
  )
  const box = shape === null ? "none" : `${Math.round(shape.width)}x${Math.round(shape.height)}`
  yield* attempt(() => context.close())
  const result: Result = {
    view,
    size,
    openMs,
    nodes,
    sweep: summary((sweep ?? "").split(",").map(Number)),
    thothFrameMs,
    renderer,
    box
  }
  return result
})

const gpuOf = Effect.fn("Spike.gpuOf")(function* (browser: Browser) {
  const page = yield* attempt(() => browser.newPage())
  const renderer = yield* attempt(() =>
    page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2")
      if (gl === null) return "no WebGL2"
      const info = gl.getExtension("WEBGL_debug_renderer_info")
      return info === null
        ? String(gl.getParameter(gl.RENDERER))
        : String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
    })
  )
  yield* attempt(() => page.close())
  return renderer
})

const plan: ReadonlyArray<readonly [View, Size]> = (["fake", "bench"] as const).flatMap((size) =>
  (["svg", "thoth"] as const).flatMap((view) => Array.from({ length: runs }, () => [view, size] as const))
)

const line = (result: Result): string =>
  [
    result.size,
    result.view,
    `nodes ${result.nodes}`,
    `open ${result.openMs.toFixed(0)}ms`,
    `frames ${result.sweep.frames}`,
    `p50 ${result.sweep.p50.toFixed(1)}`,
    `p95 ${result.sweep.p95.toFixed(1)}`,
    `max ${result.sweep.max.toFixed(1)}`,
    `slow ${result.sweep.slow}`,
    `thothCpu ${result.thothFrameMs ?? "-"}`,
    `renderer ${result.renderer ?? "-"}`,
    `box ${result.box}`
  ].join("  ")

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const home = yield* Config.String("HOME")
  const label = yield* Config.String("SPIKE_LABEL").pipe(Config.withDefault("default"))
  const flags = yield* Config.String("SPIKE_CHROME_ARGS").pipe(Config.withDefault(""))
  const extra = yield* Config.String("SPIKE_QUERY").pipe(Config.withDefault(""))
  const only = yield* Config.String("SPIKE_VIEWS").pipe(Config.withDefault("svg,thoth"))
  const out = path.join(home, "tmp", "investigations", "thoth-flow")
  yield* fs.makeDirectory(out, { recursive: true })
  const data = yield* fs.makeTempDirectory({ directory: out, prefix: "storm-" })
  const app = path.resolve("..", "apps", "storm")
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  yield* spawner.spawn(
    ChildProcess.make("bun", ["src/main.ts"], {
      cwd: app,
      stdout: "ignore",
      stderr: "inherit",
      env: { STORM_PORT: "0", STORM_DATA_DIR: data, STORM_BACKEND: "fake", STORM_LOG_LEVEL: "Warn" },
      extendEnv: true
    })
  )
  const port = yield* fs
    .readFileString(path.join(data, "port"))
    .pipe(Effect.retry({ times: 150, schedule: Schedule.spaced("200 millis") }))
  yield* Effect.sleep("1 second")
  const url = `http://127.0.0.1:${port.trim()}/`
  const token = yield* fs.readFileString(path.join(data, "secrets", "shane", "storm-token"))
  const args = flags.split(" ").filter((arg) => arg !== "")
  const browser = yield* Effect.acquireRelease(
    attempt(() => chromium.launch({ headless: true, args })),
    (opened) => attempt(() => opened.close()).pipe(Effect.orDie)
  )
  const gpu = yield* gpuOf(browser)
  const results = yield* Effect.forEach(
    plan.filter(([view]) => only.split(",").includes(view)),
    ([view, size]) => measured(browser, url, token, extra, view, size)
  )
  const report = yield* encodeReport({ label, gpu, args, results })
  yield* fs.writeFileString(path.join(out, `results-${label}.json`), report)
  yield* Effect.log(`${label}: ${gpu}`)
  yield* Effect.forEach(results, (result) => Effect.log(line(result)))
})

program.pipe(Effect.scoped, Effect.provide(BunServices.layer), BunRuntime.runMain)
