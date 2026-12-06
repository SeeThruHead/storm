import { Effect, Option, SubscriptionRef } from "effect"
import type { Scope } from "effect"
import * as Dom from "./internal/dom.ts"
import { HandleTypeId, withNode } from "./internal/handle.ts"
import type { Handle } from "./internal/handle.ts"
import { sizes, unmeasured } from "./internal/sized.ts"
import type { Size } from "./internal/sized.ts"
import { trapped } from "./internal/trapped.ts"
import { ViewScope } from "./internal/viewScope.ts"
import { fromStream } from "./Reactive.ts"
import type { Reactive } from "./Reactive.ts"

export type { Handle } from "./internal/handle.ts"
export type { Size } from "./internal/sized.ts"

export const make: Effect.Effect<Handle, never, ViewScope> = ViewScope.use(() =>
  Effect.map(SubscriptionRef.make(Option.none<Dom.Host>()), (node) => ({ [HandleTypeId]: node })),
)

export const focus = (self: Handle): Effect.Effect<void> => withNode(self, Dom.focus)

export const focusInPlace = (self: Handle): Effect.Effect<void> => withNode(self, Dom.focusInPlace)

export const select = (self: Handle, start: number, end: number = start): Effect.Effect<void> =>
  withNode(self, Dom.select(start, end))

export const scrollIntoView = (self: Handle): Effect.Effect<void> =>
  withNode(self, Dom.scrollIntoView)

export const measure = (self: Handle): Effect.Effect<Option.Option<Dom.Box>> =>
  Effect.map(SubscriptionRef.get(self[HandleTypeId]), Option.map(Dom.measure))

export const size = (self: Handle): Effect.Effect<Reactive<Size>, never, Scope.Scope> =>
  fromStream(unmeasured, sizes(self))

export const trapFocus = (
  self: Handle,
  active: Reactive<boolean>,
): Effect.Effect<void, never, Scope.Scope> => trapped(self, active)
