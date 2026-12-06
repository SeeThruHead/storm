import { Predicate } from "effect"

export const named = <A>(name: string, value: A, at = ""): A => {
  if (!Predicate.isFunction(value)) return value

  return Object.defineProperties(value, {
    name: { value: name, configurable: true },
    "~spar/at": { value: at, configurable: true },
  })
}
