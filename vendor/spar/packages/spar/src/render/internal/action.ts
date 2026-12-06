import { Effect, Predicate } from "effect"
import { Direct, isReactive } from "./reactive.ts"
import type { Now, Reactive } from "./reactive.ts"
import * as Diagnostics from "./said.ts"
import { whatIs } from "./whatIs.ts"

export const WriteTypeId: unique symbol = Symbol.for("~spar/UiWrite")

const ModifiedTypeId = "~spar/ModifiedHandler"

export type UiWrite = {
  readonly [WriteTypeId]: Effect.Effect<void>
  readonly [Symbol.iterator]: () => ReturnType<Effect.Effect<void>[typeof Symbol.iterator]>
}

export type Action = Effect.Effect<void | Action> | UiWrite | ReadonlyArray<Action>

type Before = "preventDefault" | "stopPropagation" | "followLink" | "followLinkInside"

export type Modified<Event> = {
  readonly [ModifiedTypeId]: Before
  readonly handler: Handler<Event>
}

export type Handler<Event> = Action | ((event: Event) => Action) | Modified<Event>

export const write = (effect: Effect.Effect<void>): UiWrite => ({
  [WriteTypeId]: effect,
  [Symbol.iterator]: () => effect[Symbol.iterator](),
})

export const modify = <Event>(before: Before, handler: Handler<Event>): Modified<Event> => ({
  [ModifiedTypeId]: before,
  handler,
})

const isWrite = (action: unknown): action is UiWrite => Predicate.hasProperty(action, WriteTypeId)

const isModified = (handler: unknown): handler is Modified<Event> =>
  Predicate.hasProperty(handler, ModifiedTypeId)

const isTrustedListener = (handler: unknown): handler is (event: Event) => Action =>
  Predicate.isFunction(handler)

const isEffect = (value: unknown): value is Effect.Effect<unknown> => Effect.isEffect(value)

const isList = (value: unknown): value is ReadonlyArray<unknown> => Array.isArray(value)

export const isAction = (value: unknown): value is Action =>
  isList(value) || isEffect(value) || isWrite(value)

type Present = Reactive<unknown> & { readonly [Direct]: Now<unknown> }

const isPresent = (value: unknown): value is Present =>
  isReactive(value) && value[Direct] !== undefined

export const isHandler = (value: unknown): boolean => {
  if (isPresent(value)) return isHandler(value[Direct].read())

  return isTrustedListener(value) || isModified(value) || isAction(value)
}

const refused = (value: unknown): Error =>
  new Error(
    Diagnostics.text("SPAR_NOT_AN_ACTION", {
      said: `A handler gave something that cannot be run: ${whatIs(value)}.`,
    }),
  )

export const run = (action: unknown): Effect.Effect<void> => {
  if (isWrite(action)) return action[WriteTypeId]
  if (isEffect(action))
    return Effect.flatMap(action, (next) => (isAction(next) ? run(next) : Effect.void))
  if (isList(action)) return Effect.forEach(action, run, { discard: true })
  if (Predicate.isNullish(action)) return Effect.void

  return Effect.die(refused(action))
}

const isPlainClick = (event: Event): boolean => {
  if (!(event instanceof MouseEvent)) return false
  if (event.button !== 0) return false

  return !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
}

export const anchorUnder = (event: Event): HTMLAnchorElement | null =>
  event.target instanceof Element ? event.target.closest("a[href]") : null

const onlyScrolls = (anchor: HTMLAnchorElement): boolean => {
  if (anchor.hash === "") return false
  if (anchor.pathname !== window.location.pathname) return false

  return anchor.search === window.location.search
}

const staysInTheApp = (anchor: HTMLAnchorElement | null): anchor is HTMLAnchorElement => {
  if (anchor === null) return false
  if (anchor.origin !== window.location.origin) return false
  if (anchor.hasAttribute("target") || anchor.hasAttribute("download")) return false

  return !onlyScrolls(anchor)
}

const takesOver: Readonly<Record<Before, (event: Event) => boolean>> = {
  preventDefault: (event) => {
    event.preventDefault()

    return true
  },
  stopPropagation: (event) => {
    event.stopPropagation()

    return true
  },
  followLink: (event) => {
    if (!isPlainClick(event)) return false

    event.preventDefault()

    return true
  },
  followLinkInside: (event) => {
    if (!isPlainClick(event)) return false
    if (!staysInTheApp(anchorUnder(event))) return false

    event.preventDefault()

    return true
  },
}

const modified = (handler: Modified<Event>, event: Event): unknown => {
  if (!takesOver[handler[ModifiedTypeId]](event)) return []

  return toAction(handler.handler, event)
}

export const toAction = (handler: unknown, event: Event): unknown => {
  if (isPresent(handler)) return toAction(handler[Direct].read(), event)
  if (isModified(handler)) return modified(handler, event)

  return isTrustedListener(handler) ? handler(event) : handler
}
