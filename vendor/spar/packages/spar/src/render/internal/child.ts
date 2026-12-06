import { Predicate } from "effect"
import { isElement } from "./element.ts"
import type { Element } from "./element.ts"
import { isReactive } from "./reactive.ts"
import type { Reactive } from "./reactive.ts"
import * as Diagnostics from "./said.ts"
import { whatIs } from "./whatIs.ts"

type Written = string | number | bigint

export type Kinds<Place, Drawn> = {
  readonly text: (text: Written, place: Place) => Drawn
  readonly nothing: (place: Place) => Drawn
  readonly reactive: (source: Reactive<unknown>, place: Place) => Drawn
  readonly many: (children: ReadonlyArray<unknown>, place: Place) => Drawn
  readonly element: (element: Element, place: Place) => Drawn
}

const isWritten = (child: unknown): child is Written =>
  Predicate.isString(child) || Predicate.isNumber(child) || Predicate.isBigInt(child)

const isNothing = (child: unknown): boolean => Predicate.isNullish(child) || child === false

const isMany = (child: unknown): child is ReadonlyArray<unknown> => Array.isArray(child)

const refused = (child: unknown): Error =>
  new Error(
    Diagnostics.text("SPAR_CHILD_NOT_DRAWN", {
      said: `A view was given something to show that cannot be drawn: ${whatIs(child)}.`,
    }),
  )

export const draw = <Place, Drawn>(
  child: unknown,
  place: Place,
  kinds: Kinds<Place, Drawn>,
): Drawn => {
  if (isWritten(child)) return kinds.text(child, place)
  if (isNothing(child)) return kinds.nothing(place)
  if (isReactive(child)) return kinds.reactive(child, place)
  if (isMany(child)) return kinds.many(child, place)
  if (isElement(child)) return kinds.element(child, place)

  throw refused(child)
}

const alwaysText: Kinds<void, boolean> = {
  text: () => true,
  nothing: () => true,
  reactive: () => false,
  many: () => false,
  element: () => false,
}

export const isText = (child: unknown): boolean => draw(child, undefined, alwaysText)

const changed = (): never => {
  throw new Error(Diagnostics.text("SPAR_ELEMENT_AFTER_TEXT"))
}

const onlyText: Kinds<void, string> = {
  text: String,
  nothing: () => "",
  reactive: changed,
  many: changed,
  element: changed,
}

export const textOf = (child: unknown): string => draw(child, undefined, onlyText)
