import { Effect, Predicate } from "effect"
import type { Handler } from "./internal/action.ts"
import { TypeId, atOf, nameOf } from "./internal/component.ts"
import { drawingView, writtenHere } from "./internal/drawing.ts"
import { fragment, intrinsic } from "./internal/element.ts"
import type { Element as SparElement } from "./internal/element.ts"
import type { Handle } from "./internal/handle.ts"
import { drawnPlainly } from "./internal/inspect.ts"
import { withParts } from "./internal/parts.ts"
import type { Part, PartOn } from "./internal/parts.ts"
import { placedIn } from "./internal/placed.ts"
import type { Derived, Reactive, TypeId as ReactiveId, Typed } from "./internal/reactive.ts"
import { mountedEffect } from "./internal/viewParts.ts"
import type { Markup } from "./Markup.ts"
import type { Built, View } from "./View.ts"

type Nothing = false | null | undefined

type Child = string | number | Reactive<string | number | Nothing> | SparElement | Nothing

export type Children = Child | ReadonlyArray<Children>

type Attribute<A> = A | Reactive<A>

type Same<X, Y> = (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false

type Writable<T> = {
  [K in keyof T]-?: Same<{ [Q in K]: T[K] }, { -readonly [Q in K]: T[K] }> extends true ? K : never
}[keyof T]

type Scalar = string | number | boolean | null

type NotProperties =
  | "innerHTML"
  | "outerHTML"
  | "innerText"
  | "outerText"
  | "textContent"
  | "nodeValue"
  | "className"
  | "htmlFor"
  | "style"
  | `on${string}`

type PropertyNames<T> = {
  [K in Writable<T> & string]: K extends NotProperties ? never : T[K] extends Scalar ? K : never
}[Writable<T> & string]

type Properties<T> = { readonly [K in PropertyNames<T>]?: Attribute<T[K]> }

type Events<Target, EventMap> = {
  readonly [Name in keyof EventMap & string as `on${Capitalize<Name>}`]?: Handler<
    EventMap[Name] & { readonly currentTarget: Target }
  >
}

type StyleNames = {
  [K in keyof CSSStyleDeclaration & string]: CSSStyleDeclaration[K] extends string ? K : never
}[keyof CSSStyleDeclaration & string]

export type Styles = { readonly [K in StyleNames]?: Attribute<string | number | null> } & {
  readonly [custom: `--${string}`]: Attribute<string | number | null>
}

export type Classes = Readonly<Record<string, Attribute<boolean>>>

type Used<Taken = Part> = Taken | Nothing | ReadonlyArray<Taken | Nothing>

type PartNames =
  | "accept"
  | "autocomplete"
  | "checked"
  | "dir"
  | "disabled"
  | "hidden"
  | "href"
  | "id"
  | "indeterminate"
  | "inert"
  | "inputMode"
  | "max"
  | "min"
  | "multiple"
  | "name"
  | "noValidate"
  | "placeholder"
  | "readOnly"
  | "required"
  | "scrollLeft"
  | "scrollTop"
  | "spellcheck"
  | "step"
  | "tabIndex"
  | "title"
  | "type"

type Placed = Omit<Html<"input">, "value"> & Html<"form"> & Html<"a">

type PartOf<Node extends HTMLElement> = Partial<Pick<Placed, Exclude<PartNames, "type">>> &
  Events<Node, HTMLElementEventMap> &
  Pick<Common, "for" | "ref" | "role"> & {
    readonly style?: Styles
  } & {
    readonly [name: `aria-${string}` | `data-${string}`]: Attribute<
      string | number | boolean | null
    >
  }

export type PartAttributes = PartOf<HTMLElement> & {
  readonly type?: Attribute<string>
  readonly value?: TypedValue
}

type InputValue =
  | { readonly type: "hidden"; readonly value?: Attribute<string> }
  | { readonly type?: Attribute<string>; readonly value?: TypedValue }

export type InputPartAttributes = PartOf<HTMLInputElement> & InputValue

export type SelectPartAttributes = PartOf<HTMLSelectElement> & {
  readonly value?: Attribute<string>
}

type Common = {
  readonly children?: Children
  readonly ref?: Handle
  readonly key?: string | number
  readonly class?: Attribute<string> | Classes
  readonly style?: Attribute<string> | Styles
  readonly for?: Attribute<string>
  readonly role?: Attribute<string>
  readonly markup?: Attribute<Markup>
} & {
  readonly [name: `aria-${string}` | `data-${string}`]: Attribute<string | number | boolean | null>
}

type SvgAttributeNames =
  | "viewBox"
  | "xmlns"
  | "d"
  | "x"
  | "y"
  | "x1"
  | "y1"
  | "x2"
  | "y2"
  | "cx"
  | "cy"
  | "r"
  | "rx"
  | "ry"
  | "dx"
  | "dy"
  | "width"
  | "height"
  | "points"
  | "transform"
  | "fill"
  | "stroke"
  | "opacity"
  | "offset"
  | "mask"
  | "filter"
  | "href"
  | "id"
  | "gradientUnits"
  | "gradientTransform"
  | "patternUnits"
  | "preserveAspectRatio"
  | "markerWidth"
  | "markerHeight"
  | "refX"
  | "refY"
  | "orient"
  | "stroke-width"
  | "stroke-linecap"
  | "stroke-linejoin"
  | "stroke-dasharray"
  | "stroke-dashoffset"
  | "stroke-opacity"
  | "fill-opacity"
  | "fill-rule"
  | "clip-rule"
  | "clip-path"
  | "stop-color"
  | "stop-opacity"
  | "text-anchor"
  | "dominant-baseline"
  | "font-size"
  | "font-family"
  | "font-weight"

type SvgAttributes = { readonly [K in SvgAttributeNames]?: Attribute<string | number> } & {
  readonly tabIndex?: Attribute<number>
}

type Html<Tag extends keyof HTMLElementTagNameMap> = Common & {
  readonly use?: Used<Part | PartOn<Tag>>
} & Properties<HTMLElementTagNameMap[Tag]> &
  Events<HTMLElementTagNameMap[Tag], HTMLElementEventMap>

type TypedValue = string | Typed<string>

type InputElement = Omit<Html<"input">, "type" | "value"> & InputValue

type TextareaElement = Omit<Html<"textarea">, "readOnly" | "value"> &
  (
    | { readonly readOnly: true; readonly value?: Attribute<string> }
    | { readonly readOnly?: Attribute<boolean>; readonly value?: TypedValue }
  )

type HtmlElements = {
  readonly [Tag in keyof HTMLElementTagNameMap]: Tag extends "input"
    ? InputElement
    : Tag extends "textarea"
      ? TextareaElement
      : Html<Tag>
}

type SvgElements = {
  readonly [Tag in Exclude<keyof SVGElementTagNameMap, keyof HTMLElementTagNameMap>]: Common & {
    readonly use?: Used
  } & SvgAttributes &
    Events<SVGElementTagNameMap[Tag], SVGElementEventMap>
}

type Unfollowed<A> = A extends { readonly [ReactiveId]: unknown } ? never : A

type Followed<Props> = {
  [K in keyof Props]: K extends "children" ? Props[K] : Props[K] | Derived<Unfollowed<Props[K]>>
}

type Given<Tag, Props> = Tag extends { readonly [TypeId]: unknown }
  ? Props
  : Tag extends View<never>
    ? Followed<Props>
    : Props

export declare namespace JSX {
  type LibraryManagedAttributes<Tag, Props> = Given<Tag, Props>
  type Element = SparElement
  type ElementType = keyof IntrinsicElements | View<never> | Built<never, never, unknown>
  type IntrinsicAttributes = { readonly key?: string | number }
  type ElementChildrenAttribute = { readonly children: unknown }
  type IntrinsicElements = HtmlElements & SvgElements
}

const isBare = (tag: View<never> | Built<never>): boolean =>
  tag !== Fragment && !Predicate.hasProperty(tag, TypeId)

const attributesOf = (
  tag: string,
  props: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> => ("use" in props ? withParts(props, tag) : props)

export const jsx = <Props extends Readonly<Record<string, unknown>>>(
  tag: string | View<Props> | Built<Props>,
  props: Props,
): SparElement => {
  if (Predicate.isString(tag)) return intrinsic(tag, attributesOf(tag, props), drawingView())

  const drawn = tag(props)
  if (!Effect.isEffect(drawn))
    return isBare(tag) ? drawnPlainly(tag, nameOf(tag), props, drawn) : drawn

  const name = nameOf(tag)

  return placedIn(writtenHere(), name, mountedEffect(name, props, drawn, atOf(tag)))
}

export const jsxs = jsx

export const jsxDEV = jsx

export const Fragment = (props: { readonly children?: Children }): SparElement =>
  fragment([props.children])
