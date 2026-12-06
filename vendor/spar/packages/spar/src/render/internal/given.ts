import { Predicate } from "effect"
import { isHandler } from "./action.ts"
import { isHandle } from "./handle.ts"
import type { Handle } from "./handle.ts"
import { isReactive } from "./reactive.ts"
import * as Diagnostics from "./said.ts"
import { whatIs } from "./whatIs.ts"
import * as Markup from "../Markup.ts"

type Written = string | number | bigint

export type Kinds<At, Set> = {
  readonly text: (text: Written, at: At) => Set
  readonly flag: (on: boolean, at: At) => Set
  readonly nothing: (at: At) => Set
}

type Each = Readonly<Record<string, unknown>>

const isWritten = (value: unknown): value is Written =>
  Predicate.isString(value) || Predicate.isNumber(value) || Predicate.isBigInt(value)

const refused = (name: string, value: unknown): Error =>
  new Error(
    Diagnostics.text("SPAR_ATTRIBUTE_NOT_SET", {
      said: `${name} was given something it cannot be: ${whatIs(value)}.`,
    }),
  )

export const attribute = <At, Set>(
  name: string,
  value: unknown,
  at: At,
  kinds: Kinds<At, Set>,
): Set => {
  if (isWritten(value)) return kinds.text(value, at)
  if (Predicate.isBoolean(value)) return kinds.flag(value, at)
  if (Predicate.isNullish(value)) return kinds.nothing(at)

  throw refused(name, value)
}

export const flag = (name: string, value: unknown): boolean => {
  if (Predicate.isBoolean(value)) return value
  if (Predicate.isNullish(value)) return false

  throw refused(name, value)
}

export const style = (name: string, value: unknown): string | undefined => {
  if (isWritten(value)) return String(value)
  if (Predicate.isNullish(value) || value === false) return undefined

  throw refused(name, value)
}

export const markup = (value: unknown): string => {
  if (Markup.isMarkup(value)) return Markup.htmlOf(value)
  if (Predicate.isNullish(value)) return ""

  throw refused("markup", value)
}

export const ref = (value: unknown): ReadonlyArray<Handle> => {
  if (isHandle(value)) return [value]
  if (Predicate.isNullish(value)) return []
  if (Array.isArray(value)) return value.flatMap(ref)

  throw refused("ref", value)
}

export const handler = (name: string, value: unknown): ReadonlyArray<unknown> => {
  if (isHandler(value)) return [value]
  if (Predicate.isNullish(value)) return []

  throw refused(name, value)
}

const isPlain = (value: object): boolean => {
  const prototype: unknown = Object.getPrototypeOf(value)

  return prototype === null || prototype === Object.prototype
}

const isSplit = (name: string): boolean => name === "class" || name === "style"

export const isEach = (name: string, value: unknown): value is Each =>
  isSplit(name) && Predicate.isReadonlyObject(value) && !isReactive(value) && isPlain(value)
