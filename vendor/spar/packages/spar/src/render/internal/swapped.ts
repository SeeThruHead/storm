import { Array, Predicate } from "effect"
import * as Cell from "./cell.ts"
import { fragment, isElement } from "./element.ts"
import type { Drawn, Element } from "./element.ts"
import { map } from "./reactive.ts"
import type { Reactive } from "./reactive.ts"

const made = Cell.make(0)

const keys = new WeakMap<object, string>()

const newKey = (element: object): string => {
  const key = `element-${made.read()}`

  made.write(made.read() + 1)
  keys.set(element, key)

  return key
}

const keyOf = (value: unknown): string =>
  Predicate.isObjectKeyword(value) ? (keys.get(value) ?? newKey(value)) : String(value)

const drawn = (value: unknown): Element => (isElement(value) ? value : fragment([value]))

export const rowsOf = (source: Reactive<unknown>): Drawn<unknown> => ({
  kind: "drawn",
  items: map(source, Array.of),
  key: keyOf,
  draw: (_key, _item, first) => drawn(first),
})
