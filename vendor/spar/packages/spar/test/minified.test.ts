import { describe, expect, it } from "@effect/vitest"
import { fireEvent, screen, waitFor } from "@testing-library/dom"
import { Effect } from "effect"
import { sparJsx } from "spar/transform/bun"
import type * as Siblings from "./fixtures/Siblings.tsx"

const built = Effect.fnUntraced(function* (minify: boolean) {
  const outdir = `${process.cwd()}/node_modules/.cache/spar-minified-${minify}`

  yield* Effect.tryPromise(() =>
    Bun.build({
      entrypoints: [`${process.cwd()}/test/fixtures/Siblings.tsx`],
      outdir,
      target: "browser",
      minify,
      plugins: [sparJsx],
      external: ["effect", "effect/*"],
    }),
  )

  const path = `${outdir}/Siblings.js`

  return yield* Effect.tryPromise((): Promise<typeof Siblings> => import(path))
})

const building = 30_000

const statuses = () => screen.getAllByRole("status").map((node) => node.textContent)

const shows = (expected: ReadonlyArray<string>) =>
  Effect.tryPromise(() => waitFor(() => expect(statuses()).toEqual(expected)))

const pressed = (name: string, nth: number) =>
  Effect.sync(() => {
    screen
      .getAllByRole("button", { name })
      .slice(nth, nth + 1)
      .forEach((button) => fireEvent.click(button))
  })

describe("a production build, minified", () => {
  it.live(
    "keeps every component's own name, and the places an unminified server gives",
    () =>
      Effect.gen(function* () {
        const plain = yield* built(false)
        const minified = yield* built(true)
        const inBrowser = yield* minified.rendered

        expect(inBrowser.ui).toEqual([
          "Page / Apples: open",
          "Page / Pears: open",
          "Page / Plums: open",
          "Page / Plums#2: open",
        ])
        expect(new Set(inBrowser.stores).size).toBe(2)
        expect(inBrowser).toEqual(yield* plain.rendered)
      }),
    building,
  )

  it.live(
    "shares neither UI state nor a scoped store between siblings",
    () =>
      Effect.gen(function* () {
        const { mounted } = yield* built(true)

        yield* Effect.forkScoped(mounted(document.body), { startImmediately: true })
        yield* shows(["false", "0", "false", "0", "false", "false"])
        yield* pressed("Open apples", 0)
        yield* shows(["true", "0", "false", "0", "false", "false"])
        yield* pressed("Add pears", 0)
        yield* shows(["true", "0", "false", "1", "false", "false"])
        yield* pressed("Open plums", 1)
        yield* shows(["true", "0", "false", "1", "false", "true"])
      }).pipe(Effect.scoped),
    building,
  )
})
