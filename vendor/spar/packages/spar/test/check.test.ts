import { describe, expect, it } from "vitest"
import { check, format, isViewFile } from "../src/transform/check.ts"

const rules = (source: string): ReadonlyArray<string> =>
  check("View.tsx", source).map((violation) => violation.rule)

const made = (name: string, params: string, body: string): string =>
  `export const ${name} = function ${name}(${params}) { return ${body} }`

describe("the JSX build check", () => {
  it("says where each problem is, one to a line", () => {
    const source = [
      made("List", "{ items }", "<ul>{f(<li />)}</ul>"),
      made("Panel", "{ open }", "<div>{open || <p>Open</p>}</div>"),
    ].join("\n")
    const reports = format(check("src/Views.tsx", source)).split("\n\n")

    expect(reports).toHaveLength(2)
    expect(reports[0]).toMatch(/^\[SPAR_JSX_OUTSIDE_VIEW\] \S.*\n {2}at src\/Views\.tsx:1:\d+\n/)
    expect(reports[1]).toMatch(/^\[SPAR_JSX_OUTSIDE_VIEW\] \S.*\n {2}at src\/Views\.tsx:2:\d+\n/)
  })

  it("takes what a component's generator returns as a view", () => {
    const source = `export const Count = Effect.fn("Count")(function* () {\n  const store = yield* CounterStore\n  return <output>{store.select.count}</output>\n})`

    expect(rules(source)).toEqual([])
  })

  it("only looks at view files, whatever a bundler adds after the name", () => {
    expect(isViewFile("src/RowView.tsx")).toBe(true)
    expect(isViewFile("src/RowView.tsx?v=3")).toBe(true)
    expect(isViewFile("src/Row.ts")).toBe(false)
    expect(isViewFile("src/RowView.tsx.map")).toBe(false)
    expect(isViewFile("src/notes.tsxt")).toBe(false)
  })

  it("accepts a view made with its props, whose body is JSX with reactive holes", () => {
    const body = `(
        <li>{Reactive.map(title, (text) => text.trim())}<button onClick={onRemove}>Remove</button></li>
      )`

    expect(rules(made("Row", "{ title, onRemove }", body))).toEqual([])
    expect(rules(`const Rows = pipe(() => <><li>One</li></>, wrap)`)).toEqual([])
  })

  it("accepts a view written as a plain function, and as the last step of an Effect", () => {
    expect(
      rules(`export const Row = ({ title }: { readonly title: string }) => <li>{title}</li>`),
    ).toEqual([])
    expect(rules(`export function Row() {\n  return <li>Row</li>\n}`)).toEqual([])
    expect(
      rules(
        `export const Row = Effect.fn("Row")(function* () { return 1 }, Effect.map((n) => <li>{n}</li>))`,
      ),
    ).toEqual([])
  })

  it("rejects JSX built into a list by any of the ways to build one", () => {
    expect(rules("const rows = items.flatMap((item) => [<li>{item}</li>])")).toEqual([
      "jsx-only-in-views",
    ])
    expect(rules("const rows = items.reduce((all, item) => [...all, <li />], [])")).toEqual([
      "jsx-only-in-views",
    ])
    expect(rules("const rows = items.map((item) => <>{item}</>)")).toEqual(["jsx-only-in-views"])
  })

  it("accepts JSX handed to any other call, and JSX inside an element that is itself allowed", () => {
    expect(rules("const page = framed(<main />)")).toEqual([])
    expect(rules("const page = kit.framed(<main />)")).toEqual([])
    expect(rules("const page = <main><h1>One</h1><><p>Two</p></></main>")).toEqual([])
  })

  it("rejects JSX made before the Effect it is given to, and accepts it made inside one", () => {
    expect(rules("const Page = () => Effect.succeed(<main />)")).toEqual(["jsx-inside-its-effect"])
    expect(rules("const Page = () => Effect.as(loaded, <><p /></>)")).toEqual([
      "jsx-inside-its-effect",
    ])
    expect(rules(`const Page = Effect.fn("Page")(() => Effect.sync(() => <main />))`)).toEqual([])
    expect(rules(`const Page = Effect.fn("Page")(() => Effect.succeed(() => <main />))`)).toEqual(
      [],
    )
    expect(
      rules(
        `const Page = Effect.fn("Page")(() => Effect.succeed(function () { return <main /> }))`,
      ),
    ).toEqual([])
    expect(rules("const Page = () => Other.succeed(<main />)")).toEqual([])
    expect(rules("const Page = () => <main>{Effect.succeed(<p />)}</main>")).toEqual([
      "jsx-only-in-views",
    ])
    expect(rules("const rows = items.map(() => { const row = () => <li />; return row })")).toEqual(
      ["jsx-only-in-views"],
    )
  })

  it("says what is wrong and how to fix it, and checks the needs of the file's own children", () => {
    const list = "const rows = items.map((item) => <li />)"
    const page = `const Label = Effect.fn("Label")(function* () {\n  return { notes: yield* NotesStore }\n}, Effect.map((props) => <p />))\nconst Page = (props) => <main><Label /></main>\nApp.mount(Page, { layer: Layer.empty })`

    expect(check("List.tsx", list)[0]?.message).toContain(
      "JSX is in a place the build does not follow",
    )
    expect(check("List.tsx", list)[0]?.message).toContain("draw a list with .map and a key")
    expect(rules(page)).toEqual(["child-needs-a-service"])
  })

  it("does not take another module's run as running an Effect", () => {
    expect(rules("const done = Other.runSync(work)")).toEqual([])
  })

  it("still rejects a list built in a hole of such a view", () => {
    expect(
      rules(
        `export const List = Effect.fn("List")(building, Effect.map((items) => <ul>{items.map((item) => <li>{item}</li>)}</ul>))`,
      ),
    ).toEqual(["jsx-only-in-views"])
  })

  it("rejects a list built by mapping to JSX inside a hole of what is not a view", () => {
    const list = "({ items }) => <ul>{items.map((item) => <li>{item}</li>)}</ul>"

    expect(rules(`const list = ${list}`)).toEqual(["jsx-only-in-views"])
    expect(rules(`const List = ${list}`)).toEqual(["row-without-a-key"])
  })

  it("rejects a conditional that picks JSX inside a hole of what is not a view", () => {
    const panel = '({ open }) => <div>{open ? <p>Open</p> : "Closed"}</div>'

    expect(rules(`const panel = ${panel}`)).toEqual(["jsx-only-in-views"])
    expect(rules(`const Panel = ${panel}`)).toEqual([])
  })

  it("rejects an inline function returning JSX passed to mapBy", () => {
    const source = `const rows = Reactive.mapBy((todo) => todo.id, ({ todo }) => <li>{todo}</li>, (todo) => ({ todo }))`

    expect(rules(source)).toEqual(["jsx-only-in-views"])
  })

  it("rejects a second spread on an element, where the first would be lost", () => {
    expect(rules("const A = (props) => <p {...props.a} {...props.b} />")).toEqual(["two-spreads"])
    expect(rules("const A = (props) => <p {...props.a} id={props.b} />")).toEqual([])
    expect(rules("const A = (props) => <Row {...props.a} {...props.b} />")).toEqual([])
  })

  it("rejects a spread after a handler, a ref or a use, where it would replace them", () => {
    const attributes = ["onClick={a}", "ref={a}", "use={a}", "onPointerdown={a}"]

    expect(
      attributes.flatMap((each) => rules(`const A = (props) => <p ${each} id="x" {...props} />`)),
    ).toEqual(attributes.map(() => "spread-after-handler"))
    expect(
      attributes.flatMap((each) => rules(`const A = (props) => <p {...props} ${each} />`)),
    ).toEqual([])
    expect(rules('const A = (props) => <p id="x" only="y" reference="z" {...props} />')).toEqual([])
    expect(rules("const A = (props) => <p onClick={props.a} ref={props.b} />")).toEqual([])
    expect(rules("const A = (props) => <Row onClick={props.a} {...props} />")).toEqual([])
    expect(rules("const A = (p) => <p onClick={p.a} {...p.b} {...p.c} />")).toEqual(["two-spreads"])
  })

  it("rejects running an Effect from a view and reports where", () => {
    const source = `export const Count = function Count({ count }) {\n  const now = Effect.runSync(held.get)\n  return <output>{now}</output>\n}`

    expect(check("Count.tsx", source)).toMatchObject([
      { rule: "no-effect-run-in-views", file: "Count.tsx", line: 2, column: 15 },
    ])
  })
})
