import { describe, expect, it } from "@effect/vitest"
import { check } from "../src/transform/check.ts"

const at = (source: string) =>
  check("a.tsx", source).flatMap(({ rule, line, column }) =>
    rule === "handle-read-as-value"
      ? [source.split("\n")[line - 1]?.slice(column - 1, column + 9)]
      : [],
  )

const typed = (
  body: string,
  param = "{ open, a }: { readonly open: UiState.UiState<boolean>; readonly a: boolean }",
) => at(`UiState; const A = View.of((${param}) => ${body})`)

const made = (build: string, body: string) =>
  at(`const A = Effect.fn("A")(function* () { ${build} }, Effect.map(View.of((props) => ${body})))`)

describe("UI state tested as if it were its value", () => {
  it("is refused where the prop's type says it is", () => {
    expect(typed("<p>{open ? <b /> : <i />}</p>")).toEqual(["open ? <b "])
    expect(typed("<p>{open && <b />}</p>")).toEqual(["open && <b"])
    expect(typed("<p title={!open ? 1 : 2} />")).toEqual(["open ? 1 :"])
    expect(typed("<p title={`${open}`} />")).toHaveLength(1)
    expect(typed("<p>{(open) ? 1 : 2}</p>")).toHaveLength(1)
    expect(typed("<p>{a && open && <b />}</p>")).toHaveLength(1)
    expect(typed("<p>{a && (open || a) ? 1 : 2}</p>")).toHaveLength(1)
    expect(typed("<p>{list.map((b) => <i key={b}>{open ? 1 : 2}</i>)}</p>")).toHaveLength(1)
    expect(typed("<p>{props.open ? 1 : 2}</p>", "props: { open: UiState<boolean> }")).toHaveLength(
      1,
    )
    expect(
      typed("<p>{shown ? 1 : 2}</p>", "{ open: shown }: { open: UiState.UiState<x> }"),
    ).toHaveLength(1)
    expect(
      at(
        "type P = { open: UiState.UiState<boolean> }\nconst A = View.of(({ open }: P) => <p>{open ? 1 : 2}</p>)",
      ),
    ).toHaveLength(1)
  })

  it("is refused through a name the file gives its type", () => {
    expect(
      at(
        "type Open = UiState.UiState<boolean>\nconst A = View.of(({ open }: { open: Open }) => <p>{open ? 1 : 2}</p>)",
      ),
    ).toHaveLength(1)
    expect(
      at(
        "type Open = Other<boolean>\ntype B = UiState<x>\nconst A = View.of(({ open }: { open: Open }) => <p>{open ? 1 : 2}</p>)",
      ),
    ).toEqual([])
  })

  it("is refused for a Reactive, and in a plain function", () => {
    const refusedFor = (type: string) =>
      at(`const A = ({ open }: { open: ${type} }) => <p>{open ? 1 : 2}</p>`)

    expect(refusedFor("Reactive.Reactive<x>")).toHaveLength(1)
    expect(refusedFor("Reactive.Derived<x>")).toHaveLength(1)
    expect(refusedFor("Reactive<x>")).toHaveLength(1)
    expect(refusedFor("UiState.UiState<x>")).toHaveLength(1)
    expect(refusedFor("boolean")).toEqual([])
    expect(refusedFor("Reactive.Other<x>")).toEqual([])
    expect(
      at("function A(props: { open: Reactive<x> }) { return <p>{props.open && 1}</p> }"),
    ).toHaveLength(1)
    expect(at("const a = ({ open }: { open: Reactive<x> }) => <p>{open ? 1 : 2}</p>")).toEqual([])
  })

  it("is refused where the view's Schemas say it is", () => {
    const drawn = (field: string, body: string) =>
      at(`const A = Props.view({ open: ${field}, a: S })(({ open, a }) => ${body})`)

    expect(drawn("Props.State(S)", "<p>{open ? 1 : 2}</p>")).toHaveLength(1)
    expect(drawn("Props.State(S)", "<p>{a ? 1 : 2}</p>")).toEqual([])
    expect(drawn("S", "<p>{open ? 1 : 2}</p>")).toEqual([])
    expect(drawn("Props.Other(S)", "<p>{open ? 1 : 2}</p>")).toEqual([])
    expect(at("const A = Props.view(fields)(({ open }) => <p>{open ? 1 : 2}</p>)")).toEqual([])
    expect(
      at("const A = Props.view({ ...b, [c]: 1 })(({ open }) => <p>{open ? 1 : 2}</p>)"),
    ).toEqual([])
  })

  it("is refused where the component's own Effect made it", () => {
    const build = 'const open = yield* UiState.make("open", S, false); return { open, a: 1 }'

    expect(made(build, "<p>{props.open ? <b /> : <i />}</p>")).toEqual(["props.open"])
    expect(made(build, "<p>{props.a ? <b /> : <i />}</p>")).toEqual([])
    expect(
      made('return { open: yield* UiState.make("open", S, false) }', "<p>{props.open && 1}</p>"),
    ).toHaveLength(1)
    expect(
      made(
        'const x = yield* UiState.make("open", S, 1); return { open: x }',
        "<p>{!props.open}</p>",
      ),
    ).toHaveLength(1)
    expect(
      at(
        'const A = pipe(Effect.fn("A")(function* () { const open = yield* UiState.make("a", S, 1); return { open } }, Effect.map(View.of(({ open }) => <p>{open ? 1 : 2}</p>))), View.portal)',
      ),
    ).toHaveLength(1)
  })

  it("is left alone where it is a handle, a value, or another's name", () => {
    expect(typed("<p>{open}</p>")).toEqual([])
    expect(typed("<input value={open} onInput={() => UiState.set(open, true)} />")).toEqual([])
    expect(typed("<p>{a ? open : 1}</p>")).toEqual([])
    expect(typed("<p>{a && open}</p>")).toEqual([])
    expect(typed("<p>{list.map(({ b }) => (open ? 1 : b))}</p>")).toHaveLength(1)
    expect(typed("<p>{list.map(({ open }) => (open ? 1 : 2))}</p>")).toEqual([])
    expect(typed("<p>{a ? <b /> : <i />}</p>")).toEqual([])
    expect(typed("<p>{list.map((open) => <i key={open}>{open ? 1 : 2}</i>)}</p>")).toEqual([])
    expect(
      typed(
        "<p>{list.map((props) => props.open ? 1 : 2)}</p>",
        "props: { open: UiState.UiState<x> }",
      ),
    ).toEqual([])
    expect(
      typed("<p>{list.map((b) => props.open ? b : 2)}</p>", "props: { open: UiState.UiState<x> }"),
    ).toHaveLength(1)
    expect(
      typed("<p>{(() => open ? 1 : 2)()}</p>", "{ ...open }: { open: UiState.UiState<x> }"),
    ).toEqual([])
    expect(typed("<p>{open ? 1 : 2}</p>", "{ a: { open } }: { a: UiState.UiState<x> }")).toEqual([])
    expect(typed("<p>{this.open ? 1 : 2}</p>", "props: { open: UiState.UiState<x> }")).toEqual([])
    expect(typed("<p>{f().open ? 1 : 2}</p>", "props: { open: UiState.UiState<x> }")).toEqual([])
    expect(typed("<p>{other.open ? 1 : 2}</p>", "props: { open: UiState.UiState<x> }")).toEqual([])
    expect(typed("<p>{props[open] ? 1 : 2}</p>", "props: { open: UiState.UiState<x> }")).toEqual([])
    expect(typed("<p>{props.a.open ? 1 : 2}</p>", "props: { open: UiState.UiState<x> }")).toEqual(
      [],
    )
    expect(typed("<p>{open ? 1 : 2}</p>", "{ open }: { open: UiState.Other<x> }")).toEqual([])
    expect(typed("<p>{open ? 1 : 2}</p>", "{ open }: { open: Other.UiState<x> }")).toEqual([])
    expect(typed("<p>{open ? 1 : 2}</p>", "{ open }: { open: boolean; b: UiState<x> }")).toEqual([])
    expect(typed("<p>{open ? 1 : 2}</p>", "{ open }: Imported")).toEqual([])
    expect(typed("<p>{open ? 1 : 2}</p>", "{ open }: A.B")).toEqual([])
    expect(typed("<p>{open ? 1 : 2}</p>", "{ open }: never")).toEqual([])
    expect(typed("<p>{open ? 1 : 2}</p>", "{ open }")).toEqual([])
    expect(typed("<p>{open ? 1 : 2}</p>", "{ open }: { open(): UiState<x> }")).toEqual([])
    expect(typed("<p>{open ? 1 : 2}</p>", "{ open, ...rest }: { open: UiState<x> }")).toEqual([
      "open ? 1 :",
    ])
    expect(at("const A = View.of(Drawn); type P = UiState<x>")).toEqual([])
    expect(
      made(
        'const open = yield* Other.make("open", S, false); return { open }',
        "<p>{props.open ? 1 : 2}</p>",
      ),
    ).toEqual([])
    expect(
      made(
        'const open = yield* UiState.other("open"); return { open }',
        "<p>{props.open ? 1 : 2}</p>",
      ),
    ).toEqual([])
    expect(made("return { ...UiState, [a]: 1, open: 2 }", "<p>{props.open ? 1 : 2}</p>")).toEqual(
      [],
    )
    expect(
      at(
        'const A = Other.fn("A")(function* () { const open = yield* UiState.make("a", S, 1); return { open } }, Effect.map(View.of(({ open }) => <p>{open ? 1 : 2}</p>)))',
      ),
    ).toEqual([])
    expect(at("const A = (open: UiState<boolean>) => <p>{open ? 1 : 2}</p>")).toEqual([])
  })
})
