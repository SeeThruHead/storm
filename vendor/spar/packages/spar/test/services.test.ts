import { describe, expect, it } from "vitest"
import { sparDevtools } from "spar/devtools/vite"
import { describeServices } from "../src/transform/services.ts"

const made = `import { Component } from "spar"

const agent = Effect.fnUntraced(function* () {
  const outbox = yield* Outbox.Outbox
  const router = yield* Router.Router
  const again = yield* Outbox.Outbox
  const lower = yield* helper
  const made = yield* effect.Thing
  const called = yield* helper()

  return { outbox, router, again, lower, made, called }
})

export const Sidebar = Effect.fn("Sidebar")(
  function* () {
    const board = yield* BoardStore
    const record = yield* RecordQuery.ask("name")

    return { board, record, ...(yield* agent) }
  },
  Effect.map((props) => <nav />),
)

export const Plain = () => <p />
`

describe("naming the services a component uses, for the inspector", () => {
  it("adds the services a component's Effect and the Effects it yields name", () => {
    const described = describeServices("Sidebar.tsx", made)

    expect(described).toContain(
      `Effect.map(__sparComponent.seeing((props) => <nav />)), __sparComponent.using(["BoardStore","RecordQuery","Outbox.Outbox","Router.Router"])`,
    )
    expect(described).toContain("export const Plain = () => <p />")
    expect(
      described.startsWith(`import { Component as __sparComponent } from "spar"; import`),
    ).toBe(true)
    expect(described.split("\n")).toHaveLength(made.split("\n").length)
    expect(describeServices("plain.ts", "export const a = 1")).toBe("export const a = 1")
  })

  it("keeps apart what two components of one file call by the same name", () => {
    const two = `const { size } = settings
const A = Effect.fn("A")(function* () { const store = yield* OneStore; return { store } }, Effect.map(V))
export const B = Effect.fn("B")(function* () { const store = yield* TwoStore; return { store } }, Effect.map(V))`
    const described = describeServices("two.ts", two)

    expect(described).toContain(`using(["OneStore"]))\nexport const B`)
    expect(described.endsWith(`using(["TwoStore"]))`)).toBe(true)
  })

  it("adds a step to each Effect component that uses any", () => {
    const source = `import { Effect } from "effect"
export const Counter = Effect.fn("Counter")(function* () {
  const store = yield* CounterStore
  return { store }
}, Effect.map(View),)
const Plain = Effect.fn("Plain")(() => Effect.succeed({}), Effect.map(View))
const helper = Effect.fn("helper")(function* () { yield* Other })`
    const described = describeServices("Counter.tsx", source)

    expect(described).toContain(
      'Effect.map(__sparComponent.seeing(View)), __sparComponent.using(["CounterStore"]),)',
    )
    expect(described).toContain(
      "Effect.succeed({}), Effect.map(__sparComponent.seeing(View)))\nconst helper",
    )
    expect(described.split("__sparComponent.using")).toHaveLength(2)
    expect(sparDevtools().transform(source, "/app/src/Counter.tsx")?.code).toBe(described)
  })

  it("the dev plugin only rewrites the app's own files that make components", () => {
    expect(sparDevtools().enforce).toBe("pre")
    expect(sparDevtools().transform(made, "/app/src/Sidebar.tsx")?.code).toContain(
      `__sparComponent.using(["BoardStore"`,
    )
    expect(sparDevtools().transform(made, "/app/src/Sidebar.tsx")?.map).toBeNull()
    expect(sparDevtools().transform(made, "/app/src/Sidebar.tsx?v=2")?.code).toContain(
      "__sparComponent",
    )
    expect(sparDevtools().transform(made, "/app/node_modules/pkg/Sidebar.tsx")).toBeNull()
    expect(sparDevtools().transform(made, "/app/src/styles.css")).toBeNull()
    expect(sparDevtools().transform("export const a = 1", "/app/src/a.ts")).toBeNull()
  })
})
