import { Context, Effect } from "effect"
import type { Scope } from "effect"
import * as Cell from "./cell.ts"
import * as Child from "./child.ts"
import * as Dom from "./dom.ts"
import { TypeId, toldBy } from "./element.ts"
import type { Element, Intrinsic, Rows } from "./element.ts"
import * as Given from "./given.ts"
import { fromCell, isReactive } from "./reactive.ts"
import type { Reactive } from "./reactive.ts"
import { rowsOf } from "./swapped.ts"

type Piece = { readonly text: boolean; readonly html: string }

type Pieces = Effect.Effect<ReadonlyArray<Piece>, never, Scope.Scope>

const comment = (data: string): string => `<!--${data}-->`

const escaped = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")

const voids: ReadonlySet<string> = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
])

const attributeName = (name: string): string => name.toLowerCase()

const isEventName = (name: string): boolean => /^on[A-Z]/.test(name)

const now = (value: unknown): Effect.Effect<unknown> =>
  isReactive(value) ? value.get : Effect.succeed(value)

const eachNow = (record: Readonly<Record<string, unknown>>) =>
  Effect.forEach(Object.entries(record), ([name, value]) =>
    Effect.map(now(value), (current) => [name, current] as const),
  )

const attribute = (name: string, text: string | undefined): string =>
  text === undefined ? "" : ` ${name}="${escaped(text)}"`

const classText = (pairs: ReadonlyArray<readonly [string, unknown]>): string =>
  pairs.flatMap(([names, on]) => (Given.flag(`class ${names}`, on) ? [names.trim()] : [])).join(" ")

const styleText = (pairs: ReadonlyArray<readonly [string, unknown]>): string =>
  pairs
    .flatMap(([property, value]) => {
      const text = Given.style(`style ${property}`, value)

      return text === undefined ? [] : [`${Dom.cssName(property)}: ${text}`]
    })
    .join("; ")

const unsent = (_given: ReadonlyArray<unknown>): string => ""

const attributeOf = (name: string, value: unknown): Effect.Effect<string> => {
  if (name === "children" || name === "markup") return Effect.succeed("")
  if (isEventName(name)) return Effect.sync(() => unsent(Given.handler(name, value)))
  if (name === "ref") return Effect.sync(() => unsent(Given.ref(value)))
  if (name === "class" && Given.isEach(name, value)) {
    return Effect.map(eachNow(value), (pairs) => attribute("class", classText(pairs)))
  }
  if (Given.isEach(name, value)) {
    return Effect.map(eachNow(value), (pairs) => attribute("style", styleText(pairs)))
  }

  return Effect.map(now(value), (current) =>
    attribute(attributeName(name), Dom.attributeText(name, current)),
  )
}

const joined = (pieces: ReadonlyArray<Piece>): string =>
  pieces
    .map((piece, index) =>
      piece.text && pieces[index - 1]?.text === true
        ? `${comment(Dom.textBreak)}${piece.html}`
        : piece.html,
    )
    .join("")

const textPiece = (value: unknown): Piece => ({ text: true, html: escaped(Child.textOf(value)) })

const solid = (html: string): ReadonlyArray<Piece> => [{ text: false, html }]

const intrinsic: (element: Intrinsic) => Pieces = Effect.fnUntraced(function* (element: Intrinsic) {
  const attributes = yield* Effect.forEach(Object.entries(element.props), ([name, value]) =>
    attributeOf(name, value),
  )
  const open = `<${element.tag}${attributes.join("")}>`
  if (voids.has(element.tag)) return solid(open)
  if (element.props["markup"] !== undefined) {
    const html = yield* now(element.props["markup"])

    return solid(`${open}${Given.markup(html)}</${element.tag}>`)
  }

  const inside = yield* pieces(element.props["children"])

  return solid(`${open}${joined(inside)}</${element.tag}>`)
})

export const Marked = Context.Reference<boolean>("spar/internal/html/Marked", {
  defaultValue: () => false,
})

const plain = (element: Element): Effect.Effect<string, never, Scope.Scope> => {
  if (element[TypeId] === "Intrinsic") return Effect.map(intrinsic(element), joined)

  return Effect.map(pieces(element), (inside) => `${comment("")}${joined(inside)}${comment("")}`)
}

const span = (element: Element): Effect.Effect<string, never, Scope.Scope> =>
  Effect.flatMap(Effect.service(Marked), (marked) =>
    Effect.map(plain(element), (html) =>
      marked ? `${comment(Dom.partStart)}${html}${comment(Dom.partEnd)}` : html,
    ),
  )

const rowElement = <A>(rows: Rows<A>, item: A): Effect.Effect<Element, never, Scope.Scope> => {
  const key = rows.key(item)
  const shown = fromCell(Cell.make(item))

  const told = toldBy(rows, [[key, item]])

  return told.kind === "drawn"
    ? Effect.sync(() => told.draw(key, shown, item))
    : told.mount(key, shown)
}

const list = <A>(rows: Rows<A>): Pieces =>
  rows.items.get.pipe(
    Effect.flatMap(Effect.forEach((item) => Effect.flatMap(rowElement(rows, item), span))),
    Effect.map((all) => solid(`${comment(Dom.listStart)}${all.join("")}${comment(Dom.listEnd)}`)),
  )

const ofElement = (element: Element): Pieces => {
  if (element[TypeId] === "Intrinsic") return intrinsic(element)
  if (element[TypeId] === "Fragment") return pieces(element.children)
  if (element[TypeId] === "Portal") return Effect.succeed([])

  return element.open(list)
}

const reactive = (source: Reactive<unknown>): Pieces =>
  Effect.flatMap(source.get, (value) =>
    Child.isText(value) ? Effect.succeed([textPiece(value)]) : list(rowsOf(source)),
  )

const written: Child.Kinds<void, Pieces> = {
  text: (text) => Effect.succeed([textPiece(text)]),
  nothing: () => Effect.succeed([]),
  reactive,
  many: (children) => Effect.map(Effect.forEach(children, pieces), (all) => all.flat()),
  element: ofElement,
}

const pieces = (child: unknown): Pieces =>
  Effect.suspend(() => Child.draw(child, undefined, written))

export const toHtml = (child: unknown): Effect.Effect<string, never, Scope.Scope> =>
  Effect.map(pieces(child), joined)
