import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { moonProject, rewriteManifest } from "./sparVendor.ts"

const upstream = {
  name: "spar",
  private: true,
  scripts: { typecheck: "tsgo", lint: "oxlint", test: "vitest", mutation: "stryker run" },
  dependencies: { effect: "4.1.4", "oxc-parser": "0.99.0" },
  devDependencies: {
    "@effect/vitest": "4.1.4",
    "@spar/lint": "workspace:*",
    "@stryker-mutator/core": "10.1.1",
    oxlint: "1.91.0",
    vitest: "5.0.5"
  },
  exports: { ".": "./src/index.ts" }
}

describe("rewriteManifest", () => {
  it.effect("pins Effect and the tooling to Storm's versions and drops what Storm does not run", () =>
    Effect.gen(function* () {
      const text = yield* rewriteManifest(JSON.stringify(upstream))

      expect(JSON.parse(text)).toEqual({
        name: "spar",
        private: true,
        scripts: { typecheck: "tsgo", test: "vitest" },
        dependencies: { effect: "4.2.0", "oxc-parser": "0.99.0" },
        devDependencies: { "@effect/vitest": "4.2.0", vitest: "5.1.2" },
        exports: { ".": "./src/index.ts" }
      })
    })
  )

  it.effect("keeps the upstream key order so a refresh diff stays small", () =>
    Effect.gen(function* () {
      const text = yield* rewriteManifest(JSON.stringify(upstream))

      expect(Object.keys(JSON.parse(text))).toEqual(Object.keys(upstream))
    })
  )

  it.effect("leaves a dependency field it does not understand untouched", () =>
    Effect.gen(function* () {
      const text = yield* rewriteManifest(JSON.stringify({ name: "odd", dependencies: ["effect"] }))

      expect(JSON.parse(text)).toEqual({ name: "odd", dependencies: ["effect"] })
    })
  )

  it.effect("rejects a manifest that is not JSON", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(rewriteManifest("{"))

      expect(failure._tag).toBe("SchemaError")
    })
  )
})

describe("moonProject", () => {
  it("names the project so it cannot collide with Storm's own, and reruns ui when spar changes", () => {
    expect(moonProject("spar")).toContain("id: spar-spar")
    expect(moonProject("ui")).toContain("id: spar-ui")
    expect(moonProject("ui")).toContain("- /vendor/spar/packages/spar/src/**/*")
    expect(moonProject("spar")).not.toContain("/vendor/spar/packages/spar/src")
  })
})
