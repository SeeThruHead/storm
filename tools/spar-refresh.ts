import { BunRuntime } from "@effect/platform-bun"
import { Effect, Schema } from "effect"
import {
  droppedPaths,
  moonProject,
  rewriteManifest,
  upstreamPaths,
  vendoredPackages,
  vendorRoot
} from "./sparVendor.ts"

class RefreshFailed extends Schema.TaggedError<RefreshFailed, { readonly brand: unique symbol }>()("RefreshFailed", {
  step: Schema.String
}) {}

const repoRoot = new URL("..", import.meta.url).pathname
const source = Bun.argv[2] ?? `${Bun.env["HOME"]}/code/spar`
const target = `${repoRoot}${vendorRoot}`

const run = (step: string, command: ReadonlyArray<string>, cwd = repoRoot) =>
  Effect.tryPromise({
    try: async () => {
      const child = Bun.spawn([...command], { cwd, stdout: "pipe", stderr: "inherit" })
      const output = await new Response(child.stdout).text()
      const code = await child.exited

      return code === 0 ? output : Promise.reject(new Error(String(code)))
    },
    catch: () => new RefreshFailed({ step })
  })

const write = (step: string, path: string, text: string) =>
  Effect.tryPromise({ try: () => Bun.write(path, text), catch: () => new RefreshFailed({ step }) })

const read = (step: string, path: string) =>
  Effect.tryPromise({ try: () => Bun.file(path).text(), catch: () => new RefreshFailed({ step }) })

const vendorPackage = Effect.fn("sparRefresh.vendorPackage")(function* (name: (typeof vendoredPackages)[number]) {
  const manifestPath = `${target}/packages/${name}/package.json`
  const manifest = yield* read(`read ${name} manifest`, manifestPath)

  const rewritten = yield* rewriteManifest(manifest).pipe(
    Effect.mapError(() => new RefreshFailed({ step: `decode ${name} manifest` }))
  )

  yield* write(`write ${name} manifest`, manifestPath, rewritten)
  yield* write(`write ${name} moon.yml`, `${target}/packages/${name}/moon.yml`, moonProject(name))
})

const patches = Effect.fn("sparRefresh.patches")(function* () {
  const listed = yield* run("list patches", ["git", "ls-files", `${vendorRoot}/patches/*.patch`])

  return listed
    .split("\n")
    .filter((line) => line.length > 0)
    .toSorted()
})

const refresh = Effect.fn("sparRefresh.refresh")(function* () {
  const commit = (yield* run("read upstream commit", ["git", "-C", source, "rev-parse", "HEAD"])).trim()
  yield* run("clear old copy", ["rm", "-rf", `${target}/packages`, `${target}/apps`])
  const archive = `${target}/upstream.tar`
  yield* run("archive upstream", ["git", "-C", source, "archive", "-o", archive, "HEAD", ...upstreamPaths])
  yield* run("unpack upstream", ["tar", "-xf", archive, "-C", target])
  yield* run("remove archive", ["rm", archive])
  yield* run("drop unused files", ["rm", "-rf", ...droppedPaths.map((path) => `${target}/${path}`)])
  yield* Effect.forEach(vendoredPackages, vendorPackage)
  const found = yield* patches()
  yield* Effect.forEach(found, (patch) => run(`apply ${patch}`, ["git", "apply", patch]))
  yield* write("record upstream commit", `${target}/UPSTREAM`, `${commit}\n`)
  yield* run("install", ["bun", "install"])
  yield* Effect.log(`Spar ${commit} vendored with ${found.length} patch(es)`)
})

BunRuntime.runMain(refresh())
