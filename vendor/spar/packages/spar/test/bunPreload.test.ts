import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"

const served = `
import { Effect } from "effect"
import { rendered } from "./test/fixtures/Siblings.tsx"

console.log((await Effect.runPromise(rendered)).ui.join("\\n"))
`

const ran = (...flags: ReadonlyArray<string>) =>
  Effect.tryPromise(async () => {
    const server = Bun.spawn(["bun", ...flags, "-e", served], { stdout: "pipe", stderr: "pipe" })
    const [out, error] = await Promise.all([
      new Response(server.stdout).text(),
      new Response(server.stderr).text(),
    ])

    return { out, error }
  })

describe("a server Bun runs from source", () => {
  it.live(
    "gives every component the name it has in the browser, with the preload",
    () =>
      Effect.gen(function* () {
        const { out } = yield* ran("--preload", "spar/transform/preload")

        expect(out.trim().split("\n")).toEqual([
          "Page / Apples: open",
          "Page / Pears: open",
          "Page / Plums: open",
          "Page / Plums#2: open",
        ])
      }),
    20_000,
  )

  it.live(
    "does not draw a component it cannot name, without it",
    () =>
      Effect.gen(function* () {
        const { out, error } = yield* ran()

        expect(out).toBe("")
        expect(error).toContain("SPAR_COMPONENT_WITHOUT_A_NAME")
        expect(error).toContain("--preload spar/transform/preload")
      }),
    20_000,
  )

  it.live("is given the plugin by loading the preload", () =>
    Effect.gen(function* () {
      const loaded = yield* Effect.tryPromise(() => import("spar/transform/preload"))

      expect(Object.keys(loaded)).toEqual([])
    }),
  )
})
