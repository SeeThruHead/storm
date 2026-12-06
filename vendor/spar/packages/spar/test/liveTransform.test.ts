import { describe, expect, it } from "@effect/vitest"
import { check } from "../src/transform/check.ts"
import { nameComponents } from "../src/transform/names.ts"

const view = (param: string, body: string) => `const A = View.of((${param}) => ${body})`

const written = (param: string, body: string): string =>
  read(param, body).replace(/__sparLive\.(?:value|argument)\(([\w.]+)\)/g, "$1")

const read = (param: string, body: string): string => {
  const [, text = ""] =
    /View\.of\(\([^)]*\) => ([\s\S]*), true\)/.exec(
      nameComponents("a.tsx", view(param, body), { locations: false }),
    ) ?? []

  return text
}

const exact = (param: string, body: string) => read(param, body)

const uses = (body: string, param = "props") =>
  [...exact(param, body).matchAll(/__sparLive\.(value|argument)\(([\w.]+)\)/g)].map(
    ([, use, name]) => `${use} ${name}`,
  )

const draws = (body: string, param = "{ a, b }") => code(`const A = (${param}) => ${body}`)

const code = (source: string) => nameComponents("a.tsx", source, { locations: false })

const props = (body: string) => written("props", body)

const same = (body: string) => expect(props(body)).toBe(body)

const refused = (source: string) =>
  check("a.tsx", source)
    .map(({ rule }) => rule)
    .filter((rule) => rule !== "component-without-a-name")

const refusedIn = (body: string, param = "props") => refused(view(param, body))

describe("what the build writes for a view with plain props", () => {
  it("reads what an expression reads, each once", () => {
    expect(props("<p>{props.a + 1}</p>")).toBe(
      "<p>{__sparLive.hole([props.a], (__spar0) => (__spar0 + 1))}</p>",
    )
    expect(props("<p>{props.a * props.b + props.a}</p>")).toBe(
      "<p>{__sparLive.hole([props.a, props.b], (__spar0, __spar1) => (__spar0 * __spar1 + __spar0))}</p>",
    )
    expect(written("{ a, b: c }", "<p>{a + c.d}</p>")).toBe(
      "<p>{__sparLive.hole([a, c], (__spar0, __spar1) => (__spar0 + __spar1.d))}</p>",
    )
    expect(props("<p>{(props.a as number)!.toFixed(props.b)}</p>")).toBe(
      "<p>{__sparLive.hole([props.a, props.b], (__spar0, __spar1) => ((__spar0 as number)!.toFixed(__spar1)))}</p>",
    )
    expect(props("<p>{names[props.a]}</p>")).toBe(
      "<p>{__sparLive.hole([props.a], (__spar0) => (names[__spar0]))}</p>",
    )
  })

  it("leaves alone what reads no prop, or is only one", () => {
    same("<p>{props.a}</p>")
    same('<p title="b" class={c}>{d + 1}</p>')
    same("<p title={props.a}>{[props.a, 1]}</p>")
    same("<p hidden {...props} />")
    same("<p {...rest} />")
    same("<p>{other.a + 1}</p>")
    same("<p>{{ props: 1 }.props}</p>")
    same("<><p /></>")
    same("<p>text <b>more</b></p>")
    same("<p>{other.props + 1}</p>")
    expect(written("", "<p>{a + 1}</p>")).toBe("<p>{a + 1}</p>")
  })

  it("reads inside elements, fragments, lists of children and records", () => {
    const hole = "__sparLive.hole([props.a], (__spar0) => (__spar0 + 1))"

    expect(props("<><p><b>{props.a + 1}</b></p></>")).toBe(`<><p><b>{${hole}}</b></p></>`)
    expect(props("<p>{[, props.a + 1]}</p>")).toBe(`<p>{[, ${hole}]}</p>`)
    expect(props("<p>{[props.a + 1, 2]}</p>")).toBe(`<p>{[${hole}, 2]}</p>`)
    expect(props("<p style={{ order: props.a + 1, color: c }} />")).toBe(
      `<p style={{ order: ${hole}, color: c }} />`,
    )
    expect(props("<p class={{ a: props.a }} />")).toBe("<p class={{ a: props.a }} />")
    expect(props("<p style={{ ...s, order: props.a + 1 }} />")).toBe(
      "<p style={__sparLive.hole([props.a], (__spar0) => ({ ...s, order: __spar0 + 1 }))} />",
    )
    expect(props("<p style={{ [k]: props.a }} />")).toBe(
      "<p style={__sparLive.hole([props.a], (__spar0) => ({ [k]: __spar0 }))} />",
    )
    expect(written("{ a }", "<p>{f({ a })}</p>")).toBe(
      "<p>{__sparLive.hole([a], (__spar0) => (f({ a: __spar0 })))}</p>",
    )
    expect(written("{ order }", "<p style={{ order }} />")).toBe("<p style={{ order }} />")
  })

  it("does not take another thing of the same name as a prop", () => {
    expect(written("{ a }", "<p>{list.filter((a) => a > 1).length}</p>")).toBe(
      "<p>{list.filter((a) => a > 1).length}</p>",
    )
    expect(props("<p>{list.filter((props) => props.a).length}</p>")).toBe(
      "<p>{list.filter((props) => props.a).length}</p>",
    )
    expect(written("{ a }", "<p>{list.filter(({ a }) => a).length + a}</p>")).toBe(
      "<p>{__sparLive.hole([a], (__spar0) => (list.filter(({ a }) => a).length + __spar0))}</p>",
    )
    expect(written("{ a }", "<p>{f(() => { const a = 1; return a })}</p>")).toBe(
      "<p>{f(() => { const a = 1; return a })}</p>",
    )
    expect(written("{ a }", "<p>{b.a + { a: 1 }.a}</p>")).toBe("<p>{b.a + { a: 1 }.a}</p>")
    expect(written("{ a }", "<p>{f(1 as a)}</p>")).toBe("<p>{f(1 as a)}</p>")
  })

  it("reads in a handler when it runs", () => {
    expect(props("<p onClick={() => props.save(props.a)} />")).toBe(
      "<p onClick={() => __sparLive.now(props.save)(__sparLive.now(props.a))} />",
    )
    expect(props("<p onClick={props.on ? props.a : []} />")).toBe(
      "<p onClick={__sparLive.handler(() => (__sparLive.now(props.on) ? __sparLive.now(props.a) : []))} />",
    )
    expect(props("<Row onSave={props.a.b} />")).toBe(
      "<Row onSave={__sparLive.act([props.a], () => (__sparLive.now(props.a).b))} />",
    )
    expect(props("<Row onSave={props.a ? props.b : props.a} />")).toContain(
      "act([props.a, props.b], ",
    )
    expect(props("<Row onSave={() => props.a(props.b)} />")).toBe(
      "<Row onSave={() => __sparLive.now(props.a)(__sparLive.now(props.b))} />",
    )
    expect(props("<Row onSave={props.a} onDrop={save} />")).toBe(
      "<Row onSave={props.a} onDrop={save} />",
    )
    expect(props("<p onClick={props.save} onInput={save} />")).toBe(
      "<p onClick={props.save} onInput={save} />",
    )
    expect(props("<Row pick={() => props.a} />")).toBe(
      "<Row pick={() => __sparLive.now(props.a)} />",
    )
  })

  it("gives a component what it reads, checked against the component", () => {
    expect(props("<Row a={props.a} key={props.b} c={d} />")).toBe(
      "<Row a={__sparLive.given(Row, props.a)} key={props.b} c={d} />",
    )
    expect(props("<Ui.Row a={props.a + 1} />")).toBe(
      "<Ui.Row a={__sparLive.given(Ui.Row, __sparLive.hole([props.a], (__spar0) => (__spar0 + 1)))} />",
    )
    expect(props("<Row {...props} />")).toBe("<Row {...__sparLive.givenAll(Row, props)} />")
    expect(props("<Row a={View.live(props.a)} b={View.live(props.a + 1)} />")).toBe(
      "<Row a={__sparLive.handed(props.a)} b={__sparLive.handed(__sparLive.hole([props.a], (__spar0) => (__spar0 + 1)))} />",
    )
  })

  it("chooses between JSX by which arm holds", () => {
    expect(props("<p>{props.a ? <b /> : <i />}</p>")).toBe(
      "<p>{__sparLive.choose(__sparLive.hole([props.a], (__spar0) => ((__spar0) ? 0 : 1)), [() => (<b />), () => (<i />)])}</p>",
    )
    expect(props("<p>{props.a > 1 && <b>{props.c + 1}</b>}</p>")).toBe(
      "<p>{__sparLive.choose(__sparLive.hole([props.a], (__spar0) => ((__spar0 > 1) ? 0 : -1)), [() => (<b>{__sparLive.hole([props.c], (__spar0) => (__spar0 + 1))}</b>)])}</p>",
    )
    expect(props("<p>{a ? <b /> : null}</p>")).toBe(
      "<p>{__sparLive.choose(__sparLive.hole([], () => ((a) ? 0 : -1)), [() => (<b />)])}</p>",
    )
    expect(props("<p>{(a) ? (b ? (<b />) : undefined) : false}</p>")).toContain(
      "(((a)) ? (b) ? 0 : -1 : -1)), [() => ((<b />))])",
    )
    expect(props("<p>{props.a > 1 ? <b /> : props.c < props.a ? <i /> : 1}</p>")).toBe(
      "<p>{__sparLive.choose(__sparLive.hole([props.a, props.c], (__spar0, __spar1) => ((__spar0 > 1) ? 0 : (__spar1 < __spar0) ? 1 : 2)), [() => (<b />), () => (<i />), () => (1)])}</p>",
    )
    expect(props("<p>{a ? <b /> : label}</p>")).toContain(
      "((a) ? 0 : 1)), [() => (<b />), () => (label)]",
    )
    expect(props("<p>{a && <b title={props.c + 1}>{props.d + 2}</b>}</p>")).toContain(
      "[() => (<b title={__sparLive.hole([props.c], (__spar0) => (__spar0 + 1))}>{__sparLive.hole([props.d], (__spar0) => (__spar0 + 2))}</b>)]",
    )
    expect(props("<p>{a ? <b /> : props.c + 1}</p>")).toContain(
      "[() => (<b />), () => (__sparLive.hole([props.c], (__spar0) => (__spar0 + 1)))]",
    )
    expect(props('<p>{a ? <b /> : "text"}</p>')).toContain('[() => (<b />), () => ("text")]')
    expect(props("<Row icon={props.a ? <b /> : <i />} />")).toContain("icon={__sparLive.choose(")
    expect(props("<p>{[props.a && <b />]}</p>")).toContain("{[__sparLive.choose(")
  })

  it("draws a list as rows with keys", () => {
    expect(props("<p>{props.a.map((b) => <i key={b.id} title={b.c}>{b.d + 1}</i>)}</p>")).toBe(
      "<p>{__sparLive.each(props.a, (b) => (b.id), (b, __sparKey60) => (<i  title={__sparLive.hole([b], (__spar0) => (__spar0.c))}>{__sparLive.hole([b], (__spar0) => (__spar0.d + 1))}</i>))}</p>",
    )
    expect(
      props("<p>{props.a.filter((b) => b > props.c).map((b) => <i key={b} />)}</p>"),
    ).toContain(
      "__sparLive.each(__sparLive.hole([props.a, props.c], (__spar0, __spar1) => (__spar0.filter((b) => b > __spar1))), (b) => (b), (b, ",
    )
    expect(props("<p>{names.map((b) => (<i key={b} />))}</p>")).toContain("__sparLive.each(names, ")
    expect(props("<p>{props.a?.map((b) => { return <i key={b.id}>{b.c}</i> })}</p>")).toContain(
      "__sparLive.each(props.a, (b) => (b.id), ",
    )
    expect(props("<p>{props.a.map(function (b) { return <i key={b.id} /> })}</p>")).toContain(
      "__sparLive.each(props.a, (b) => (b.id), ",
    )
    expect(props("<Row rows={props.a.map((b) => <i key={b.id} />)} />")).toContain(
      "rows={__sparLive.each(props.a, ",
    )
  })

  it("reads a row's fields by name", () => {
    expect(props("<p>{props.a.map(({ id, b: c }) => <i key={id}>{c + 1}{id}</i>)}</p>")).toMatch(
      /each\(props\.a, \(\{ id, b: c \}\) => \(id\), \(__sparItem, (__sparKey\d+)\) => \{ const c = __sparLive\.field\(__sparItem, "b"\); return \(<i >\{__sparLive\.hole\(\[c\], \(__spar0\) => \(__spar0 \+ 1\)\)\}\{\1\}<\/i>\) \}\)/,
    )
  })

  it("takes what the key reads as fixed in its row, and only there", () => {
    const row = (body: string, key = "b.id") =>
      props(`<p>{props.a.map((b) => <i key={${key}}>{${body}}</i>)}</p>`).replace(
        /__sparKey\d+/g,
        "KEY",
      )

    expect(row("b.id")).toContain("<i >{KEY}</i>")
    expect(row("b.id === props.c")).toContain(
      "{__sparLive.hole([props.c], (__spar0) => (KEY === __spar0))}",
    )
    expect(row("f(b.id)")).toContain("{f(KEY)}")
    expect(row("b.id.length")).toContain("{KEY.length}")
    expect(row("b.idea + 1")).toContain("{__sparLive.hole([b], (__spar0) => (__spar0.idea + 1))}")
    expect(row("f({ b })")).toContain("(f({ b: __spar0 }))")
    expect(row("b + 1", "b")).toContain("{KEY + 1}")
    expect(row("f({ b })", "b")).toContain("{f({ b: KEY })}")
    expect(row("!b", "b")).toContain("{!KEY}")
    expect(row("c.map((b) => b.id)")).toContain("{c.map((b) => b.id)}")
    expect(row("b.id + 1", "String(b.id)")).toContain(
      "__sparLive.hole([b], (__spar0) => (__spar0.id + 1))",
    )
    expect(row("b[id] + 1", "b[id]")).toContain("__sparLive.hole([b], ")
    expect(row("c.id", "c.id")).toContain("<i >{c.id}</i>")
    expect(
      props(
        "<p>{props.a.map((b) => <Row key={b.id} id={b.id} on={() => f(b.id, b.c)} />)}</p>",
      ).replace(/__sparKey\d+/g, "KEY"),
    ).toContain("<Row  id={KEY} on={() => f(KEY, __sparLive.now(b).c)} />")
    expect(
      props(
        "<p>{props.a.map((b) => <i key={b.id}>{b.c.map((d) => <u key={d}>{d}{b.id}</u>)}</i>)}</p>",
      ),
    ).toMatch(/<u >\{(__sparKey\d+)\}\{(?!\1)__sparKey\d+\}<\/u>/)
  })

  it("leaves a choice with no JSX an expression like any other", () => {
    expect(props("<p>{props.a ? 1 : 2}</p>")).toBe(
      "<p>{__sparLive.hole([props.a], (__spar0) => (__spar0 ? 1 : 2))}</p>",
    )
    expect(props("<p title={`${props.a} ${!props.b}`} />")).toContain("${__spar0} ${!__spar1}")
    expect(props("<p>{(props.a) || props.b}</p>")).toContain("((__spar0) || __spar1)")
  })

  it("reads a value where only a value can be meant, and asks where either could be", () => {
    expect(uses("<p>{props.a + 1}</p>")).toEqual(["value props.a"])
    expect(uses("<p>{-props.a}</p>")).toEqual(["value props.a"])
    expect(uses("<p>{props.a.b}</p>")).toEqual(["value props.a"])
    expect(uses("<p>{names[props.a]}</p>")).toEqual(["value props.a"])
    expect(uses("<p>{(props.a) ? 1 : 2}</p>")).toEqual(["value props.a"])
    expect(uses("<p>{props.a && <b />}</p>")).toEqual(["value props.a"])
    expect(uses("<p>{props.a && props.b ? <b /> : 1}</p>")).toEqual([
      "value props.a",
      "value props.b",
    ])
    expect(uses("<p title={`${props.a}`} />")).toEqual(["value props.a"])
    expect(uses("<p>{props.a.map((b) => <i key={b} />)}</p>")).toEqual(["value props.a"])
    expect(uses("<p>{f(props.a)}</p>")).toEqual(["argument props.a"])
    expect(uses("<p>{f({ b: props.a })}</p>")).toEqual(["argument props.a"])
    expect(uses("<p>{[...props.a].length}</p>")).toEqual(["argument props.a"])
    expect(uses("<p>{b ? props.a : 1}</p>")).toEqual(["argument props.a"])
    expect(uses("<p>{f(props.a) + props.a}</p>")).toEqual(["argument props.a"])
    expect(uses("<p onClick={() => f(props.a, props.b.c)} />")).toEqual([
      "argument props.a",
      "value props.b",
    ])
    expect(uses("<p onInput={() => UiState.set(props.a, 1)} />")).toEqual([])
    expect(uses("<p onInput={() => UiState.set(props.a, props.b + 1)} />")).toEqual([
      "value props.b",
    ])
    expect(uses("<p title={props.a}>{props.b}</p>")).toEqual([])
    expect(uses("<Row a={props.a} />")).toEqual([])
    expect(uses("<p>{list.map((b) => <i key={b.id}>{b.c + f(b)}</i>)}</p>")).toEqual([])
    expect(uses("<p>{f(a) + b}</p>", "{ a, b }: { a: UiState<x>; b: number }")).toEqual(["value b"])
    expect(uses("<p>{f(props.a, props.b)}</p>", "props: { a: UiState.UiState<x> }")).toEqual([
      "argument props.b",
    ])
  })

  it("is the same for a view with Schemas, whose state fields are handles", () => {
    expect(code("const A = Props.view({ a: S })(({ a }) => <p>{a + 1}</p>)")).toContain(
      "Props.view({ a: S })(({ a }) => <p>{__sparLive.hole([__sparLive.value(a)], (__spar0) => (__spar0 + 1))}</p>, true)",
    )
    expect(code("const A = Props.view({ a: Props.State(S) })(({ a }) => <p>{f(a)}</p>)")).toContain(
      "<p>{f(a)}</p>",
    )
    expect(code("const A = Props.view(fields)(({ a }) => <p>{f(a)}</p>)")).toContain(
      "__sparLive.hole([__sparLive.argument(a)], ",
    )
    expect(code("const A = Props.other({})(({ a }) => <p>{a + 1}</p>)")).not.toContain("__sparLive")
    expect(refused("const A = Props.view({})(Drawn)")).toEqual(["view-of-needs-a-function"])
    expect(refused("const A = Props.view({})((props) => { f(props.a); return <p /> })")).toEqual([
      "prop-read-once",
    ])
  })

  it("gives a call the value of what its Schema says is plain, and no other", () => {
    const inCall = (field: string) =>
      code(`const A = Props.view({ a: ${field} })(({ a }) => <p>{f(a)}</p>)`)
    const value = "__sparLive.hole([__sparLive.value(a)], "
    const argument = "__sparLive.hole([__sparLive.argument(a)], "

    expect(inCall("Schema.Boolean")).toContain(value)
    expect(inCall("Schema.Array(Schema.String)")).toContain(value)
    expect(inCall("Schema.String.check(Schema.isMinLength(1))")).toContain(value)
    expect(inCall("Shared")).toContain(argument)
    expect(inCall("Props.Action")).toContain(argument)
    expect(inCall("makes()")).toContain(argument)
    expect(
      code(
        "const A = Props.view({ a: Schema.String })((props) => <p>{f(props.a)}{g(props.b)}</p>)",
      ),
    ).toContain("__sparLive.value(props.a)")
    expect(
      code("const A = Props.view({ ...more, a: Schema.String })(({ a, b }) => <p>{f(b)}</p>)"),
    ).toContain("__sparLive.argument(b)")
    expect(
      code(
        "const A = Props.view({ a: Schema.String })(({ a }) => <p onClick={(a) => f(a)}>{a}</p>)",
      ),
    ).toContain("onClick={(a) => f(a)}")
  })

  it("does the same to a function named like a component, which needs nothing around it", () => {
    const drawn =
      "({ a }) => <p>{__sparLive.hole([__sparLive.value(a)], (__spar0) => (__spar0 + 1))}</p>"

    expect(code("const A = ({ a }) => <p>{a + 1}</p>")).toContain(
      `const A = /* @__PURE__ */ __sparLive.view("A", ${drawn})`,
    )
    expect(code("const A = function ({ a }) { return <p>{a + 1}</p> }")).toContain(
      "__sparLive.hole",
    )
    expect(code("export function A({ a }) { return <p>{a + 1}</p> }")).toContain(
      '__sparLive.view("A", A); export function A({ a }) { return <p>{__sparLive.hole(',
    )
    expect(code("const A = () => <p />")).toContain('__sparNamed("A", () => <p />)')
    expect(code("export function A() { return <p /> }")).toContain('__sparNamed("A", A); ')
    expect(code("const a = ({ b }) => <p>{b + 1}</p>")).not.toContain("__sparLive")
    expect(code("const A = ({ b }) => f(<p>{b + 1}</p>)")).not.toContain("__sparLive")
    expect(code("const A = (b) => b + 1")).not.toContain("__sparLive")
    expect(code("const A = ({ a }) => <p>{a}</p>")).not.toContain("hole")
  })

  it("draws a view that chooses what it is", () => {
    const chosen =
      "__sparLive.choose(__sparLive.hole([__sparLive.value(a)], (__spar0) => ((__spar0) ? 0 : 1)), "

    expect(code("const A = ({ a }) => a ? <b /> : <i />")).toContain(
      `({ a }) => ${chosen}[() => (<b />), () => (<i />)])`,
    )
    expect(code("const A = ({ a }) => { return (a ? <b /> : <i />) }")).toContain(
      `return (${chosen}`,
    )
    expect(code("const A = ({ a }) => a ? f : <i />")).toContain(chosen)
    expect(code("const A = ({ a }) => a && <i />")).toContain("__sparLive.choose(")
    expect(code("const A = ({ a }) => a || <i />")).not.toContain("__sparLive")
    expect(code("const A = ({ a }) => a ? 1 : 2")).not.toContain("__sparLive")
    expect(code("const A = View.of(({ a }) => a ? <b /> : <i />)")).toContain(chosen)
  })

  it("leaves what is typed as a Reactive, or given to one of its functions, as it is", () => {
    expect(draws("<p>{Reactive.map(a, f)}</p>")).toContain("<p>{Reactive.map(a, f)}</p>")
    expect(draws("<p>{Reactive.all([a, { c: b }], { ...a })}</p>")).toContain(
      "__sparLive.argument(a)",
    )
    expect(draws("<p>{Reactive.all([a, [b]])}</p>")).toContain("<p>{Reactive.all([a, [b]])}</p>")
    expect(draws("<p>{Reactive.all({ a, c: (b) })}</p>")).toContain(
      "<p>{Reactive.all({ a, c: (b) })}</p>",
    )
    expect(draws("<p>{f(a) + b}</p>", "{ a, b }: { a: Reactive<x>; b: number }")).toContain(
      "__sparLive.hole([__sparLive.value(b)], (__spar0) => (f(a) + __spar0))",
    )
    expect(draws("<p>{f(a)}</p>", "{ a }: { a: Reactive.Reactive<x> }")).toContain("<p>{f(a)}</p>")
    expect(draws("<p onClick={() => f(a)} />", "{ a }: { a: UiState.UiState<x> }")).toContain(
      "onClick={() => f(a)}",
    )
    expect(draws("{ const c = Reactive.map(a, f); return <p>{c}{b + 1}</p> }")).toContain(
      "const c = Reactive.map(a, f); return <p>{c}{__sparLive.hole([__sparLive.value(b)]",
    )
    expect(draws("{ const c = f(<i>{a + 1}</i>); return <p>{c}</p> }")).toContain(
      "f(<i>{__sparLive.hole([",
    )
    expect(draws("{ const c = (a) => <i>{a + 1}</i>; return <p>{c}</p> }")).toContain(
      "<i>{a + 1}</i>",
    )
    expect(
      refused("const A = ({ a }) => { const c = f(<i>{g(a)}</i>); return <p>{c}</p> }"),
    ).toEqual([])
    expect(
      refused("const A = (props) => { const c = <i>{f(props)}</i>; return <p>{c}</p> }"),
    ).toEqual(["prop-read-once"])
    expect(
      refused("const A = ({ a }) => { const c = f(a, <i>{a}</i>); return <p>{c}</p> }"),
    ).toEqual(["prop-read-once"])
  })

  it("reads what a block returns", () => {
    expect(props("{ const b = 1; return (<p>{props.a + b}</p>) }")).toBe(
      "{ const b = 1; return (<p>{__sparLive.hole([props.a], (__spar0) => (__spar0 + b))}</p>) }",
    )
  })

  it("imports what it uses, once, and marks the view as built", () => {
    const source = view("props", "<p>{props.a + 1}</p>")
    const whole = nameComponents("a.tsx", source)

    expect(whole.split('import * as __sparLive from "spar/live"')).toHaveLength(2)
    expect(nameComponents("a.tsx", view("props", "<p />"))).not.toContain("spar/live")
    expect(nameComponents("a.tsx", "Effect.map(View.of((p) => <i>{p.a + 1}</i>))")).toContain(
      'import * as __sparLive from "spar/live"; Effect.map(View.of(',
    )
    expect(nameComponents("a.tsx", "const of = Other.of((p) => <i>{p.a + 1}</i>)")).not.toContain(
      "__sparLive",
    )
  })
})

describe("what the build refuses in a view with plain props", () => {
  it("a prop read outside the JSX, or taken in a way it cannot follow", () => {
    expect(refusedIn("{ const b = props.a; return <p>{b}</p> }")).toEqual(["prop-read-once"])
    expect(refusedIn("{ if (props.a) return <p />; return <i /> }")).toEqual(["prop-read-once"])
    expect(refusedIn("<p>{f(props)}</p>")).toEqual(["prop-read-once"])
    expect(refusedIn("<p>{props[k]}</p>")).toEqual(["prop-read-once"])
    expect(refusedIn("<p {...f(props)} />")).toEqual(["prop-read-once"])
    expect(refusedIn("f(props.a)")).toEqual(["prop-read-once"])
    expect(refusedIn("{ const { a } = props; return <p>{a}</p> }")).toEqual(["prop-read-once"])
    expect(refusedIn("<p>{a}</p>", "{ a = 1 }")).toEqual(["prop-read-once"])
    expect(refusedIn("<p>{a}</p>", "{ ...a }")).toEqual(["prop-read-once"])
    expect(refusedIn("<p>{b}</p>", "{ a: { b } }")).toEqual(["prop-read-once"])
    expect(refusedIn("<p>{a}</p>", "[a]")).toEqual(["prop-read-once"])
    expect(refusedIn("<p>{props.a}</p>")).toEqual([])
    expect(refusedIn("<p>{a}</p>", "{ a }")).toEqual([])
  })

  it("a change made by an expression", () => {
    expect(refusedIn("<p>{props.a.sort().length}</p>")).toEqual(["effect-in-a-hole"])
    expect(refusedIn("<p>{(last = props.a) + 1}</p>")).toEqual(["effect-in-a-hole"])
    expect(refusedIn("<p>{props.a + count++}</p>")).toEqual(["effect-in-a-hole"])
    expect(refusedIn("<p>{props.a.toSorted().length}</p>")).toEqual([])
    expect(refusedIn("<p onClick={() => list.push(props.a)} />")).toEqual([])
    expect(refusedIn("<p>{list.sort().length}</p>")).toEqual([])
  })

  it("every way to change a list in place, and waiting", () => {
    const methods = [
      "push",
      "pop",
      "shift",
      "unshift",
      "splice",
      "sort",
      "reverse",
      "fill",
      "copyWithin",
    ]

    expect(methods.map((name) => refusedIn(`<p>{props.a.${name}().b}</p>`))).toEqual(
      methods.map(() => ["effect-in-a-hole"]),
    )
    expect(refused("const A = View.of(async (props) => <p>{(await props.a).b}</p>)")).toEqual([
      "effect-in-a-hole",
    ])
    expect(refusedIn("{ return f(props.a) }")).toEqual(["prop-read-once"])
    expect(refusedIn("{ return (<p>{props.a}</p>) }")).toEqual([])
    expect(refusedIn("{ return f(1) }")).toEqual([])
  })

  it("only in a view, and only what the view's own names mean", () => {
    expect(refused("const A = View.other((props) => f(props.a))")).toEqual([])
    expect(refused("const A = Other.of((props) => f(props.a)); View.of((p) => <i />)")).toEqual([])
    expect(refused("View.of((props) => <p />); const b = (props) => f(props.a)")).toEqual([])
    expect(written("{ a, b }", "<p>{list.map((a) => a + b)}</p>")).toBe(
      "<p>{__sparLive.hole([b], (__spar0) => (list.map((a) => a + __spar0)))}</p>",
    )
    expect(props("<p>{f(() => { const b = 1; return props.a + b })}</p>")).toBe(
      "<p>{__sparLive.hole([props.a], (__spar0) => (f(() => { const b = 1; return __spar0 + b })))}</p>",
    )
    expect(props("<p>{(props.a satisfies number) + 1}</p>")).toBe(
      "<p>{__sparLive.hole([props.a], (__spar0) => ((__spar0 satisfies number) + 1))}</p>",
    )
    expect(props("<myRow b={props.a} />")).toBe("<myRow b={props.a} />")
    expect(props("<p xonClick={props.a + 1} />")).toBe(
      "<p xonClick={__sparLive.hole([props.a], (__spar0) => (__spar0 + 1))} />",
    )
    expect(props("<Row a={Other.live(props.a)} b={View.other(props.a)} />")).toBe(
      "<Row a={__sparLive.given(Row, __sparLive.hole([props.a], (__spar0) => (Other.live(__spar0))))} b={__sparLive.given(Row, __sparLive.hole([props.a], (__spar0) => (View.other(__spar0))))} />",
    )
    expect(props("<p>{props.a + props.a.b}</p>")).toBe(
      "<p>{__sparLive.hole([props.a], (__spar0) => (__spar0 + __spar0.b))}</p>",
    )
  })

  it("a row with no key, or one it cannot follow", () => {
    const rows = (row: string) => refusedIn(`<p>{props.a.map(${row})}</p>`)

    expect(rows("(b) => <i key={b.id} />")).toEqual([])
    expect(rows("() => <i key={1} />")).toEqual(["row-not-followed"])
    expect(rows("(b) => <i />")).toEqual(["row-without-a-key"])
    expect(rows('(b) => <i key="b" />')).toEqual(["row-without-a-key"])
    expect(rows("(b) => <i title={b.id} />")).toEqual(["row-without-a-key"])
    expect(rows("(b, index) => <i key={index} />")).toEqual(["row-not-followed"])
    expect(rows("(b) => <><i key={b.id} /></>")).toEqual(["row-not-followed"])
    expect(rows("(b) => b.c ? <i key={b.id} /> : <u key={b.id} />")).toEqual(["row-not-followed"])
    expect(rows("(b) => { const c = b; return <i key={b.id} /> }")).toEqual(["row-not-followed"])
    expect(rows("({ b = 1 }) => <i key={b} />")).toEqual(["row-not-followed"])
    expect(rows("({ ...b }) => <i key={b.id} />")).toEqual(["row-not-followed"])
    expect(rows("({ [b]: c }) => <i key={c} />")).toEqual(["row-not-followed"])
    expect(rows('({ "b": c }) => <i key={c} />')).toEqual(["row-not-followed"])
    expect(rows("([b]) => <i key={b} />")).toEqual(["row-not-followed"])
    expect(rows("(b) => <i key={props.c} />")).toEqual(["prop-read-once"])
    expect(rows("(b) => <i key={b.id}>{f(props)}</i>")).toEqual(["prop-read-once"])
    expect(rows("(b) => <i key={b.id}>{b.c.sort().length}</i>")).toEqual(["effect-in-a-hole"])
    expect(rows("(b) => <i key={b.id}>{b.c.map((d) => <u />)}</i>")).toEqual(["row-without-a-key"])
    expect(rows("(b) => <i key={b.id} />, 1")).toEqual(["jsx-only-in-views"])
    expect(refusedIn("<p>{props.a.sort().map((b) => <i key={b.id} />)}</p>")).toEqual([
      "effect-in-a-hole",
    ])
    expect(refusedIn("<p>{props[a].map((b) => <i key={b.id} />)}</p>")).toEqual(["prop-read-once"])
    expect(refusedIn('<p>{props.a["map"]((b) => <i key={b.id} />)}</p>')).toEqual([
      "jsx-only-in-views",
    ])
    expect(refused("const A = (props) => <p>{props.a.map((b) => <i key={b.id} />)}</p>")).toEqual(
      [],
    )
    expect(refused("const a = (props) => <p>{props.a.map((b) => <i key={b.id} />)}</p>")).toEqual([
      "jsx-only-in-views",
    ])
  })

  it("JSX in an expression it does not know how to follow", () => {
    expect(refusedIn("<p>{props.a ? <b /> : <i />}</p>")).toEqual([])
    expect(refusedIn("<p>{props.a && <b />}</p>")).toEqual([])
    expect(refusedIn("<p>{props.a || <b />}</p>")).toEqual(["jsx-only-in-views"])
    expect(refusedIn("<p>{f(<b />)}</p>")).toEqual(["jsx-only-in-views"])
    expect(refusedIn("<p>{<b /> ? 1 : 2}</p>")).toEqual(["jsx-only-in-views"])
    expect(refusedIn("<p>{props.a ? f(<b />) : <i />}</p>")).toEqual(["jsx-only-in-views"])
    expect(refusedIn("<p>{props.a ? <b>{c.flatMap(() => <i />)}</b> : 1}</p>")).toEqual([
      "jsx-only-in-views",
    ])
    expect(refused("const A = (props) => <p>{props.a ? <b /> : <i />}</p>")).toEqual([])
    expect(refused("const a = (props) => <p>{props.a ? <b /> : <i />}</p>")).toEqual([
      "jsx-only-in-views",
      "jsx-only-in-views",
    ])
    expect(refusedIn("<p>{props.a.sort() ? <b /> : <i />}</p>")).toEqual(["effect-in-a-hole"])
    expect(refusedIn("<p>{f(props) ? <b /> : <i />}</p>")).toEqual(["prop-read-once"])
    expect(refusedIn("<p>{props.a ? <b>{f(props)}</b> : <i />}</p>")).toEqual(["prop-read-once"])
  })

  it("anything but a function written in place", () => {
    expect(refused("const A = View.of(CartView)")).toEqual([])
    expect(refused("const A = View.of(cartView)")).toEqual(["view-of-needs-a-function"])
    expect(refused("const A = View.of(made())")).toEqual(["view-of-needs-a-function"])
    expect(refused("const A = View.of(function (props) { return <p>{props.a}</p> })")).toEqual([])
    expect(refused("const A = Other.of(CartView)")).toEqual([])
  })

  it("says where, with its code", () => {
    expect(
      check("a.tsx", "const A = View.of((props) => {\n  f(props.a)\n  return <p />\n})"),
    ).toMatchObject([{ code: "SPAR_PROP_READ_ONCE", line: 2, column: 5 }])
  })
})
