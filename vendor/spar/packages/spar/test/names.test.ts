import { describe, expect, it } from "vitest"
import { named } from "../src/render/named.ts"
import { nameComponents } from "../src/transform/names.ts"

const naming = (file: string, source: string) =>
  nameComponents(file, source).replace(/"[^"\s]+:\d+:\d+"/g, "AT")

const bare = (source: string) =>
  nameComponents(`${process.cwd()}/src/Cart.tsx`, source, { locations: false })

const first = `import { named as __sparNamed } from "spar/named"; `

const call = (name: string, value: string) => `/* @__PURE__ */ __sparNamed("${name}", ${value}, AT)`

const says = (name: string, value: string) =>
  `/* @__PURE__ */ Object.defineProperties(${value}, { name: { value: "${name}", configurable: true }, "~spar/at": { value: AT, configurable: true } })`

const unchanged = (source: string) => expect(naming("a.tsx", source)).toBe(source)

describe("naming components in a build, so a minifier cannot take their names away", () => {
  it("names a component that is an Effect after its constant", () => {
    expect(naming("a.tsx", `const A = Effect.fn("A")(function* () {}, Effect.map(V))`)).toBe(
      `const A = ${says("A", `Effect.fn("A")(function* () {}, Effect.map(V))`)}`,
    )
    expect(naming("a.tsx", "const A = () => Effect.succeed(<p />)")).toBe(
      `${first}const A = ${call("A", "() => Effect.succeed(<p />)")}`,
    )
    expect(naming("a.tsx", "const A = function () { return <p /> }")).toBe(
      `${first}const A = ${call("A", "function () { return <p /> }")}`,
    )
  })

  it("names an Effect component by what its Effect.fn says, wherever it is written", () => {
    const made = `Effect.fn("Thread")(function* () {}, Effect.map(V))`

    expect(naming("a.tsx", `const Loaded = ${made}`)).toBe(`const Loaded = ${says("Thread", made)}`)
    expect(naming("a.tsx", `export const Thread = pipe(${made}, View.portal)`)).toBe(
      `export const Thread = pipe(${says("Thread", made)}, View.portal)`,
    )
    expect(naming("a.tsx", `const make = () => ${made}`)).toBe(
      `const make = () => ${says("Thread", made)}`,
    )
    expect(naming("a.tsx", `pipe(Effect.fn("A", { kind: "client" })(load), run)`)).toBe(
      `pipe(${says("A", `Effect.fn("A", { kind: "client" })(load)`)}, run)`,
    )
    unchanged(`const load = Effect.fn("Server.load")(function* () {})`)
    unchanged(`const load = Effect.fn("load")(function* () {})`)
  })

  it("says where each was written, from where the build runs", () => {
    const file = `${process.cwd()}/src/Cart.tsx`
    const source = 'const a = 1\nexport const Cart = Effect.fn("Cart")(load)\nconst B = () => <p />'

    expect(nameComponents(file, source)).toContain('"~spar/at": { value: "src/Cart.tsx:2:21"')
    expect(nameComponents(file, source)).toContain('() => <p />, "src/Cart.tsx:3:11")')
  })

  it("says only a file's last folders when it is outside the build's", () => {
    const source = "const B = () => <p />"

    expect(nameComponents("/home/ada/work/kit/src/Menu.tsx", source)).toContain(
      '"kit/src/Menu.tsx:1:11"',
    )
    expect(nameComponents(`${process.cwd()}/../ui/src/Menu.tsx`, source)).toContain(
      '"ui/src/Menu.tsx:1:11"',
    )
    expect(nameComponents(`${process.cwd()}/..hidden/Menu.tsx`, source)).toContain(
      '"..hidden/Menu.tsx:1:11"',
    )
  })

  it("leaves out where each was written when told to", () => {
    expect(bare("const B = () => <p />")).toBe(
      `${first}const B = /* @__PURE__ */ __sparNamed("B", () => <p />)`,
    )
    expect(bare('const A = Effect.fn("A")(load)')).toBe(
      'const A = /* @__PURE__ */ Object.defineProperties(Effect.fn("A")(load), { name: { value: "A", configurable: true } })',
    )
    expect(bare("const a = 1")).toBe("const a = 1")
  })

  it("names each constant of a file once, innermost and all", () => {
    expect(naming("a.tsx", "const A = () => <p />\nconst B = () => <i />")).toBe(
      `${first}const A = ${call("A", "() => <p />")}\nconst B = ${call("B", "() => <i />")}`,
    )
    expect(naming("a.tsx", "const A = () => { const B = () => <i />; return B }")).toBe(
      `${first}const A = ${call("A", `() => { const B = ${call("B", "() => <i />")}; return B }`)}`,
    )
  })

  it("names a declared function that draws, from the top of its file", () => {
    expect(naming("a.tsx", "export function Page() { return <p /> }")).toBe(
      `${first}__sparNamed("Page", Page); export function Page() { return <p /> }`,
    )
    expect(naming("a.tsx", "function Page() { return <>a</> }")).toBe(
      `${first}__sparNamed("Page", Page); function Page() { return <>a</> }`,
    )
    expect(naming("a.tsx", "export default function Page() { return <p /> }")).toBe(
      `${first}__sparNamed("Page", Page); export default function Page() { return <p /> }`,
    )
  })

  it("leaves everything else as it is", () => {
    unchanged("const a = () => <p />")
    unchanged("const A = 1")
    unchanged("const A = made()")
    unchanged("const A = Other.fn(1)")
    unchanged("let A")
    unchanged("const { A } = all")
    unchanged("made({}, (props) => <p />)")
    unchanged("Component.other({}, function V() {})")
    unchanged("Other.make({}, function V() {})")
    unchanged("function page() { return <p /> }")
    unchanged("function Sum() { return 1 }")
    unchanged("const run = () => { function Inner() { return <p /> } }")
    unchanged("export default <p />")
    unchanged("export { A } from './a.tsx'")
  })

  it("names a view with Schemas, and any Effect, after its constant", () => {
    expect(naming("a.tsx", "const A = Props.view({})(() => <p />)")).toBe(
      `${first}const A = ${call("A", "Props.view({})(() => <p />, true)")}`,
    )
    expect(naming("a.tsx", "const A = Effect.sync(() => 1)")).toBe(
      `${first}const A = ${call("A", "Effect.sync(() => 1)")}`,
    )
    expect(naming("a.tsx", "const A = Effect.with(1)(2)")).toBe(
      `${first}const A = ${call("A", "Effect.with(1)(2)")}`,
    )
    expect(naming("a.tsx", "const A = async function () {}, b = 2")).toBe(
      `${first}const A = ${call("A", "async function () {}")}, b = 2`,
    )
  })

  it("leaves what only looks like one of those", () => {
    unchanged("const A = Other.view({})(() => 1)")
    unchanged("const A = Props.other({})(() => 1)")
    unchanged("const A = Props.view({})")
    unchanged("const A = view({})(() => 1)")
    unchanged("const A = new Effect.Request(1)")
    unchanged("const A = Other.sync(() => 1)")
    unchanged(`pipe(Other.fn("A")(load), run)`)
    unchanged(`pipe(Effect.gen("A")(load), run)`)
    unchanged(`pipe(fn("A")(load), run)`)
    unchanged(`pipe(Effect.fn("server.A")(load), run)`)
    unchanged(`pipe(Effect.fn("A.load")(load), run)`)
    unchanged(`pipe(Effect.fn("aB")(load), run)`)
    unchanged("pipe(Effect.fn(A)(load), run)")
    unchanged("const [A] = [() => 1]")
  })

  it("leaves an installed package as it is", () => {
    const source = "export const A = () => <p />"

    expect(naming("/app/node_modules/kit/A.tsx", source)).toBe(source)
  })

  it("names what Effect.fn names in any file, an installed one included, with no import", () => {
    const source = `export const Load = Effect.fn("Load")(function* () {})`
    const loads = `export const Load = ${says("Load", `Effect.fn("Load")(function* () {})`)}`

    expect(naming("load.ts", source)).toBe(loads)
    expect(naming("/app/node_modules/kit/Load.ts", source)).toBe(loads)
  })

  it("leaves everything else in a plain file that does not use Spar as it is", () => {
    const source = `export const A = () => 1\nconst b = Effect.fn("b")(function* () {})`

    expect(naming("load.ts", source)).toBe(source)
    expect(naming("load.ts", `import { Query } from "spar"\n${source}`)).toContain(
      `__sparNamed("A", `,
    )
  })

  it("gives a function its name, and leaves any other value", () => {
    const value = { a: 1 }

    expect(named("Given", () => 1).name).toBe("Given")
    expect(
      named(
        "Again",
        named("Given", () => 1),
      ).name,
    ).toBe("Again")
    expect(named("Given", value)).toBe(value)
  })
})
