import { Effect, Schema } from "effect"

export const vendoredPackages = ["spar", "ui"] as const

export type VendoredPackage = (typeof vendoredPackages)[number]

export const vendorRoot = "vendor/spar"

export const upstreamPaths: ReadonlyArray<string> = [
  "tsconfig.base.json",
  "apps/demo/forbidden/child-needs-a-service.tsx",
  "apps/demo/src/counter/CounterStore.ts",
  ...vendoredPackages.map((name) => `packages/${name}`)
]

export const droppedPaths: ReadonlyArray<string> = [
  "packages/spar/tools",
  "packages/spar/stryker.config.json",
  "packages/spar/vitest.mutation.config.ts"
]

export const pinnedVersions: Readonly<Record<string, string>> = {
  effect: "4.2.0",
  "@effect/platform-bun": "4.2.0",
  "@effect/vitest": "4.2.0",
  "@effect/tsgo": "0.76.0",
  "@types/bun": "1.4.5",
  "@vitest/coverage-istanbul": "5.1.2",
  typescript: "7.0.2",
  vitest: "5.1.2"
}

const droppedDependencies = new Set([
  "@spar/lint",
  "@stryker-mutator/api",
  "@stryker-mutator/core",
  "@stryker-mutator/vitest-runner",
  "oxfmt",
  "oxlint"
])

const keptScripts = new Set(["typecheck", "test"])

const Dependencies = Schema.Record(Schema.String, Schema.String)

const Manifest = Schema.Record(Schema.String, Schema.Unknown)

type Manifest = typeof Manifest.Type

type Dependencies = typeof Dependencies.Type

const isDependencies = Schema.is(Dependencies)

const pinned = (dependencies: Dependencies): Dependencies =>
  Object.fromEntries(
    Object.entries(dependencies)
      .filter(([name]) => !droppedDependencies.has(name))
      .map(([name, version]) => [name, pinnedVersions[name] ?? version])
  )

const kept = (scripts: Dependencies): Dependencies =>
  Object.fromEntries(Object.entries(scripts).filter(([name]) => keptScripts.has(name)))

const rewrites: Readonly<Record<string, (field: Dependencies) => Dependencies>> = {
  scripts: kept,
  dependencies: pinned,
  devDependencies: pinned
}

const rewriteField = (key: string, value: unknown): unknown => {
  const rewrite = rewrites[key]
  if (rewrite === undefined) return value
  if (!isDependencies(value)) return value
  return rewrite(value)
}

export const vendorManifest = (manifest: Manifest): Manifest =>
  Object.fromEntries(Object.entries(manifest).map(([key, value]) => [key, rewriteField(key, value)]))

export const ManifestJson = Schema.fromJsonString(Manifest)

export const rewriteManifest = Effect.fn("sparVendor.rewriteManifest")(function* (text: string) {
  const manifest = yield* Schema.decodeEffect(ManifestJson)(text)

  return `${JSON.stringify(vendorManifest(manifest), null, 2)}\n`
})

const upstreamOf: Readonly<Record<VendoredPackage, ReadonlyArray<string>>> = {
  spar: [],
  ui: ["/vendor/spar/packages/spar/package.json", "/vendor/spar/packages/spar/src/**/*"]
}

export const moonProject = (name: VendoredPackage): string =>
  [
    "$schema: https://moonrepo.dev/schemas/project.json",
    `id: spar-${name}`,
    "fileGroups:",
    "  upstream:",
    "    - /package.json",
    "    - /vendor/spar/tsconfig.base.json",
    ...upstreamOf[name].map((path) => `    - ${path}`),
    "tasks:",
    "  typecheck:",
    "    command: bun run typecheck",
    '    inputs: ["**/*", "@group(upstream)"]',
    "  test:",
    "    command: bun run test",
    '    inputs: ["**/*", "@group(upstream)"]',
    "  check:",
    "    deps: [typecheck, test]",
    ""
  ].join("\n")
