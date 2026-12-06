import { Effect, Option, Predicate } from "effect"
import type { Schema } from "effect"
import { WriteTypeId } from "./render/build/action.ts"
import type { Action as AnyAction, Handler as AnyHandler } from "./render/build/action.ts"
import { isElement } from "./render/build/element.ts"
import type { Element as AnyElement } from "./render/build/element.ts"
import { isHandle } from "./render/build/handle.ts"
import type { Handle as AnyHandle } from "./render/build/handle.ts"
import { encoded, kind, liveWith, named, noting } from "./render/build/props.ts"
import type { Fields, Show } from "./render/build/props.ts"
import { Backing, Direct, isReactive } from "./render/build/reactive.ts"
import type { Backed, Derived, Reactive as AnyReactive } from "./render/build/reactive.ts"
import type { Live, View } from "./render/View.ts"
import { Kept } from "./internal/uiTree.ts"

export type { Field, Fields } from "./render/build/props.ts"

const current =
  (inner: Schema.Codec<unknown, unknown>): Show =>
  (value) =>
    Option.flatMap(Option.liftPredicate(value, isReactive), (reactive) =>
      Option.flatMap(Option.fromUndefinedOr(reactive[Direct]), (now) => encoded(inner)(now.read())),
    )

export const Reactive = <A>(inner: Schema.Codec<A, unknown>): Schema.declare<AnyReactive<A>> =>
  kind((value): value is AnyReactive<A> => isReactive(value), current(inner))

export const of =
  <const F extends Fields>(fields: F) =>
  <A, E, R>(
    built: Effect.Effect<A, E, R>,
    _props: Schema.Struct<F>["Type"],
  ): Effect.Effect<A, E, R> =>
    noting({ fields })(built)

type SPAR_PLAIN_PROP =
  "A view's props are plain: write the Schema of the value, and give it a Reactive."

type Plainly<F extends Fields> = {
  readonly [K in keyof F]: F[K]["Type"] extends Derived<infer _A> ? SPAR_PLAIN_PROP : F[K]
}

export function view<const F extends Fields>(
  fields: F & Plainly<F>,
): (drawing: View<Schema.Struct<F>["Type"]>, built?: true) => View<Live<Schema.Struct<F>["Type"]>>
export function view(fields: Fields): unknown {
  return (drawing: View<never>, built?: true) => liveWith(fields, drawing, built)
}

const isState = (value: unknown): boolean => {
  if (!isReactive(value)) return false

  return Predicate.hasProperty(value, Backing) && value[Backing] instanceof Kept
}

export const State = <A>(inner: Schema.Codec<A, unknown>): Schema.declare<Backed<A, Kept<A>>> =>
  kind((value): value is Backed<A, Kept<A>> => isState(value), current(inner))

const isAction = (value: unknown): value is AnyAction => {
  if (Effect.isEffect(value)) return true
  if (Array.isArray(value)) return true

  return Predicate.hasProperty(value, WriteTypeId)
}

export const Action: Schema.declare<AnyAction> = kind(isAction, named("action"))

export const Element: Schema.declare<AnyElement> = kind(isElement, named("element"))

export const Handle: Schema.declare<AnyHandle> = kind(isHandle, named("handle"))

export const Callback = <A>(
  _argument: Schema.Codec<A, unknown>,
): Schema.declare<(argument: A) => AnyAction> =>
  kind(
    (value): value is (argument: A) => AnyAction => Predicate.isFunction(value),
    named("callback"),
  )

type On<Tag> = [Tag] extends [keyof HTMLElementTagNameMap]
  ? { readonly currentTarget: HTMLElementTagNameMap[Tag] }
  : unknown

export const Handler = <
  const Name extends keyof HTMLElementEventMap,
  const Tag extends keyof HTMLElementTagNameMap | undefined = undefined,
>(
  _event: Name,
  _on?: Tag,
): Schema.declare<AnyHandler<HTMLElementEventMap[Name] & On<Tag>>> =>
  kind(
    (value): value is AnyHandler<HTMLElementEventMap[Name] & On<Tag>> =>
      Predicate.isNotNullish(value),
    named("handler"),
  )
