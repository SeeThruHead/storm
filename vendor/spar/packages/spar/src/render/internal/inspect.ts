import { Option, Predicate } from "effect"
import { named } from "../named.ts"
import * as Cell from "./cell.ts"
import { TypeId, fragment, intrinsic, isElement } from "./element.ts"
import type { Element } from "./element.ts"
import type { Fields } from "./props.ts"
import type { Path } from "./viewScope.ts"

export const mark = "data-spar-view"

export type Placed = { readonly path: Path; readonly services: ReadonlyArray<string> }

export type Seen = {
  readonly id: number
  readonly name: string
  readonly fields: Fields | undefined
  readonly props: unknown
  readonly built: unknown
  readonly placed: Option.Option<Placed>
  readonly recovers: ReadonlyArray<string>
}

const markedElement = (element: Element, id: number): Element => {
  if (element[TypeId] === "Fragment")
    return fragment(element.children.map((inner) => marked(inner, id)))
  if (element[TypeId] !== "Intrinsic") return element
  if (mark in element.props) return element

  return intrinsic(element.tag, { ...element.props, [mark]: id })
}

const marked = (child: unknown, id: number): unknown =>
  isElement(child) ? markedElement(child, id) : child

const markIn = (element: Element): Option.Option<number> => {
  if (element[TypeId] !== "Intrinsic") return Option.none()

  return Option.filter(Option.some(element.props[mark]), Predicate.isNumber)
}

export class Inspecting {
  readonly seen = new Map<number, Seen>()
  readonly last = Cell.make(0)
  readonly about = Cell.make(0)

  draw(
    name: string,
    fields: Fields | undefined,
    props: unknown,
    element: Element,
    built?: unknown,
  ): Element {
    const shown = Option.filter(markIn(element), (id) => this.seen.has(id))
    if (Option.isSome(shown)) {
      this.about.write(shown.value)

      return element
    }

    const id = this.last.read() + 1

    this.last.write(id)
    this.about.write(id)
    this.seen.set(id, { id, name, fields, props, built, placed: Option.none(), recovers: [] })

    return markedElement(element, id)
  }

  place(placed: Placed): void {
    Option.map(Option.fromUndefinedOr(this.seen.get(this.about.read())), (last) =>
      this.seen.set(last.id, { ...last, placed: Option.some(placed) }),
    )
  }

  recover(how: string): void {
    Option.map(Option.fromUndefinedOr(this.seen.get(this.about.read())), (last) =>
      this.seen.set(last.id, { ...last, recovers: [...last.recovers, how] }),
    )
  }

  find(id: number): Option.Option<Seen> {
    return Option.fromUndefinedOr(this.seen.get(id))
  }

  keepOnly(ids: ReadonlySet<number>): void {
    ;[...this.seen.keys()].filter((id) => !ids.has(id)).forEach((id) => this.seen.delete(id))
  }
}

export const inspecting = Cell.make<Option.Option<Inspecting>>(Option.none())

export const drawn = (
  name: string,
  fields: Fields | undefined,
  props: unknown,
  element: Element,
  built?: unknown,
): Element =>
  Option.match(inspecting.read(), {
    onNone: () => element,
    onSome: (inspector) => inspector.draw(name, fields, props, element, built),
  })

const showsItself = new WeakSet<object>()

export const viewWith = <Props>(
  fields: Fields,
  view: (props: Props) => Element,
): ((props: Props) => Element) => {
  const given = named(view.name, (props: Props): Element =>
    drawn(given.name, fields, props, view(props)),
  )

  showsItself.add(given)

  return given
}

export const drawnPlainly = (
  view: { readonly name: string },
  name: string,
  props: unknown,
  element: Element,
): Element => (showsItself.has(view) ? element : drawn(name, undefined, props, element))

const markOf = (target: unknown): Option.Option<number> => {
  if (!(target instanceof globalThis.Element)) return Option.none()

  return Option.map(Option.fromNullOr(target.closest(`[${mark}]`)), (owner) =>
    Number(owner.getAttribute(mark)),
  )
}

export const viewAt = (target: unknown): Option.Option<string> =>
  Option.flatMap(inspecting.read(), (inspector) =>
    Option.map(
      Option.flatMap(markOf(target), (id) => inspector.find(id)),
      (seen) => seen.name,
    ),
  )

export const placed = (path: () => Path, services: ReadonlyArray<string>): void => {
  Option.map(inspecting.read(), (inspector) => inspector.place({ path: path(), services }))
}

export const recovering = (failure: string, by: string): void => {
  Option.map(inspecting.read(), (inspector) => inspector.recover(`${failure} is shown by ${by}`))
}

const sources = new WeakMap<object, string>()

export const sourced = (value: object, label: string): void => {
  sources.set(value, label)
}

export const sourceOf = (value: unknown): Option.Option<string> => {
  if (!Predicate.isObject(value)) return Option.none()

  const direct = Option.fromUndefinedOr(sources.get(value))
  if (Option.isSome(direct)) return direct
  if (!Predicate.hasProperty(value, "self")) return Option.none()

  return Option.map(sourceOf(value.self), (label) => `made from ${label.replace("made from ", "")}`)
}
