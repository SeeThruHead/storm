import { Effect } from "effect"
import type * as Cell from "./cell.ts"
import * as Dom from "./dom.ts"
import type { Host } from "./dom.ts"

type Last = Cell.Cell<unknown>

const kept = new WeakMap<Host, Map<string, Last>>()

const slides: ReadonlySet<string> = new Set(["color", "range"])

const isInput = (node: Host): node is HTMLInputElement => node.localName === "input"

const isSlid = (node: Host): boolean => isInput(node) && slides.has(node.type)

export const isBound = (node: Host, name: string): boolean => {
  if (name === "checked") return isInput(node)
  if (name === "open") return node.localName === "details"

  return name === "value" && (node.localName === "select" || isSlid(node))
}

export const eventsOf = (node: Host, name: string): ReadonlyArray<string> => {
  if (name === "open") return ["toggle"]

  return isSlid(node) ? ["input", "change"] : ["change"]
}

export const keep = (node: Host, name: string, last: Last): void => {
  kept.set(node, new Map([...(kept.get(node) ?? []), [name, last]]))
}

const radios = (node: HTMLInputElement): ReadonlyArray<HTMLInputElement> =>
  [...node.ownerDocument.querySelectorAll<HTMLInputElement>('input[type="radio"]')].filter(
    (other) => other.name === node.name && other.form === node.form,
  )

const movedTogether = (node: Host): ReadonlyArray<Host> =>
  isInput(node) && node.type === "radio" ? radios(node) : [node]

const putBack = (node: Host): void =>
  movedTogether(node).forEach((each) =>
    kept.get(each)?.forEach((last, name) => Dom.setAttribute(each, name, last.read())),
  )

export const putBackSoon = (node: Host): Effect.Effect<void> =>
  Effect.andThen(
    Dom.nextFrame(node),
    Effect.sync(() => putBack(node)),
  )
