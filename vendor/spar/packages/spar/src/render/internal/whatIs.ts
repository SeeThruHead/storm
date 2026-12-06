import { Predicate } from "effect"

export const whatIs = (value: unknown): string => {
  if (Predicate.isFunction(value)) return "a function"
  if (!Predicate.isObjectKeyword(value)) return `${typeof value} (${String(value)})`

  return Object.getPrototypeOf(value)?.constructor?.name ?? "object"
}
