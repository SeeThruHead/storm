import { Effect, Number, Predicate, Stream } from "effect"
import { TypeId, isElement } from "./element.ts"
import type { Element } from "./element.ts"
import { make, map, succeed } from "./reactive.ts"
import type { Reactive } from "./reactive.ts"

type Counted = { readonly fixed: number; readonly following: ReadonlyArray<Reactive<number>> }

const none: Counted = { fixed: 0, following: [] }

const one: Counted = { fixed: 1, following: [] }

const added = (left: Counted, right: Counted): Counted => ({
  fixed: left.fixed + right.fixed,
  following: [...left.following, ...right.following],
})

const isNothing = (value: unknown): boolean =>
  Predicate.isNullish(value) || Predicate.isBoolean(value)

const ofElement = (element: Element): Counted => {
  if (element[TypeId] === "Fragment") return ofAll(element.children)
  if (element[TypeId] !== "Keyed") return one

  return { fixed: 0, following: [element.open((rows) => map(rows.items, (all) => all.length))] }
}

const ofAll = (values: ReadonlyArray<unknown>): Counted => values.map(counted).reduce(added, none)

const counted = (value: unknown): Counted => {
  if (isNothing(value)) return none
  if (Array.isArray(value)) return ofAll(value)
  if (isElement(value)) return ofElement(value)

  return one
}

const fromStart = (reactive: Reactive<number>): Stream.Stream<number> =>
  Stream.concat(Stream.fromEffect(reactive.get), reactive.changes)

export const count = (children: unknown): Reactive<number> => {
  const { fixed, following } = counted(children)
  if (following.length === 0) return succeed(fixed)

  return make(
    Effect.map(
      Effect.forEach(following, (each) => each.get),
      (all) => fixed + Number.sumAll(all),
    ),
    Stream.map(
      Stream.zipLatestAll(...following.map(fromStart)),
      (all) => fixed + Number.sumAll(all),
    ),
  )
}
