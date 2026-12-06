import { describe, expect, it, vi } from "vitest"
import { check, format } from "spar/transform/check"
import { digestOf } from "../src/transform/writtenBy.ts"
import {
  sparRender as renderPlugin,
  sparJsx as vitePlugin,
  sparJsxWith,
  sparRenderWith,
} from "spar/transform/vite"

const mapped = `export const rows = items.map((item) => <li>{item}</li>)`

const clean = `export const Title = ({ title }) => <h1>{title}</h1>`

const keysOf = (plugin: ReturnType<typeof sparJsxWith>): ReadonlyArray<string> => {
  const told = vi.fn<(key: () => string) => void>()

  plugin.configureVitest({ defineCacheKeyGenerator: told })

  return told.mock.calls.map(([key]) => key())
}

const written = (options: { readonly locations?: boolean }) => [
  sparJsxWith(options).transform(clean, "/app/Title.tsx")?.code,
  sparRenderWith(options).transform(clean, "/app/Title.tsx")?.code,
]

describe("the JSX build check in a build", () => {
  it("prints each violation as file, line, column, rule and what to do instead", () => {
    expect(format(check("List.tsx", mapped))).toMatch(
      /^\[SPAR_JSX_OUTSIDE_VIEW\] JSX is in a place the build does not follow.*\n {2}at List\.tsx:1:\d+\n {2}fix: In a view, choose with a ternary.*\n {2}see: LLMS\.md, section "SPAR_JSX_OUTSIDE_VIEW"$/,
    )
  })

  it("the Vite plugin stops the build on a view that breaks a rule", () => {
    expect(() => vitePlugin.transform(mapped, "/app/List.tsx")).toThrow("SPAR_JSX_OUTSIDE_VIEW")
  })

  it("the render core's Vite plugin checks JSX, and leaves where state lives to the app", () => {
    const held = `export const held = SubscriptionRef.make(0)`

    expect(() => renderPlugin.transform(mapped, "/app/src/List.tsx")).toThrow(
      "SPAR_JSX_OUTSIDE_VIEW",
    )
    expect(renderPlugin.transform(held, "/app/src/held.ts")).toBeNull()
    expect(() => vitePlugin.transform(held, "/app/src/held.ts")).toThrow("SPAR_STATE_OUTSIDE_STORE")
  })

  it("checks where state lives only in files under the app's own root", () => {
    const held = `export const held = SubscriptionRef.make(0)`
    const inApp = { environment: { config: { root: "/repo/apps/phone/" } } }

    expect(() => vitePlugin.transform.call(inApp, held, "/repo/apps/phone/src/held.ts")).toThrow(
      "SPAR_STATE_OUTSIDE_STORE",
    )
    expect(vitePlugin.transform.call(inApp, held, "/repo/packages/recorder/src/held.ts")).toBeNull()
    expect(vitePlugin.transform.call(inApp, held, "/repo/apps/phone-old/src/held.ts")).toBeNull()
  })

  it("tells Vitest what its modules were written by, so a change to it is not a stale module", () => {
    const [key, ...others] = keysOf(vitePlugin)

    expect(others).toEqual([])
    expect(key).toMatch(/^[0-9a-f]{64}$/)
    expect(keysOf(vitePlugin)).toEqual([key])
    expect(keysOf(sparJsxWith({ locations: false }))).not.toEqual([key])
    expect(digestOf(["a", "b"])).not.toBe(digestOf(["a", "c"]))
  })

  it("the Vite plugins leave out locations when told to", () => {
    expect(written({}).map((code) => code?.includes("Title.tsx:1:"))).toEqual([true, true])
    expect(written({ locations: true })).toEqual(written({}))
    expect(written({ locations: false }).map((code) => code?.includes("Title.tsx"))).toEqual([
      false,
      false,
    ])
  })

  it("the Vite plugin names the components of a clean view file, and leaves the rest untouched", () => {
    expect(vitePlugin.transform(clean, "/app/Title.tsx?v=1")).toEqual({
      code: expect.stringContaining(`__sparLive.view("Title", ({ title }) =>`),
      map: null,
    })
    expect(vitePlugin.transform("export const size = 1", "/app/size.tsx")).toBeNull()
    expect(vitePlugin.transform(mapped, "/app/notes.ts")).toBeNull()
    expect(vitePlugin.transform("export const Title = 1", "/app/styles.css")).toBeNull()
  })
})

const built = `export const Title = Effect.fn("Title")(function* () {\n  const store = yield* TitleStore\n  return { title: store.select.title }\n}, Effect.map((props) => <h1>{props.title}</h1>))`

const elsewhere = `export const List = Effect.fn("List")(function* () {\n  return { items: [] }\n}, Effect.map((props) => <ul>{props.items.map((item) => <li>{item}</li>)}</ul>))`

describe("the build check on a component with an Effect and a view", () => {
  it("accepts JSX as the view after the Effect", () => {
    expect(check("Title.tsx", built)).toEqual([])
  })

  it("still refuses JSX made in a hole of that view", () => {
    expect(check("List.tsx", elsewhere).map((violation) => violation.code)).toEqual([
      "SPAR_JSX_OUTSIDE_VIEW",
    ])
  })
})
