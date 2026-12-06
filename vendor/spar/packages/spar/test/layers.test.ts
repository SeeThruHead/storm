import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const src = join(import.meta.dirname, "../src")

const all = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((file) =>
  /\.tsx?$/.test(file),
)

const renderCore = all.filter((file) => file.startsWith("render/"))

const outside = all.filter((file) => !file.startsWith("render/"))

const stateLayer = [
  "Backend.ts",
  "Form.ts",
  "Held.ts",
  "Outbox.ts",
  "Props.ts",
  "Query.ts",
  "State.ts",
  "Store.ts",
  "Tabs.ts",
  "UiState.ts",
  "internal/dehydrated.ts",
  "internal/givenUp.ts",
  "internal/journal.ts",
  "internal/pieces.ts",
  "internal/queryResult.ts",
  "internal/replay.ts",
  "internal/seed.ts",
  "internal/store.ts",
  "internal/uiTree.ts",
  "internal/uiTrees.ts",
  "internal/uiWrite.ts",
  "internal/within.ts",
  "internal/written.ts",
]

const importsOf = (file: string): ReadonlyArray<string> =>
  [...readFileSync(join(src, file), "utf8").matchAll(/(?:from |import )"(\.[^"]+)"/g)].map(
    (found) => join(file, "..", found[1] ?? ""),
  )

const isPublic = (file: string): boolean => /^render\/([^/]+|build\/[^/]+)$/.test(file)

const isForHosts = (file: string): boolean => /^render\/host\/[^/]+$/.test(file)

describe("the render core", () => {
  it("is all of src/render", () => {
    expect(renderCore.length).toBeGreaterThan(39)
  })

  it.each(renderCore)("%s imports nothing of stores, UI state, queries or the router", (file) => {
    expect(importsOf(file).filter((imported) => !imported.startsWith("render/"))).toEqual([])
  })
})

describe("what is built on the render core", () => {
  it.each(outside)("%s reaches none of its internals", (file) => {
    const core = importsOf(file).filter((imported) => imported.startsWith("render/"))

    expect(core.filter((imported) => !isPublic(imported) && !isForHosts(imported))).toEqual([])
  })

  it.each(stateLayer)(
    "%s needs only its public API, and nothing of a page, a server or the router",
    (file) => {
      const beyond = importsOf(file).filter(
        (imported) => !isPublic(imported) && !stateLayer.includes(imported),
      )

      expect(beyond).toEqual([])
    },
  )
})
