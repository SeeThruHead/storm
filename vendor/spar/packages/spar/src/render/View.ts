import { Context, Effect, Layer, Schema, Scope } from "effect"
import * as Cell from "./internal/cell.ts"
import type { TypeId } from "./internal/component.ts"
import { count as counted } from "./internal/count.ts"
import { report } from "./internal/crash.ts"
import * as Dom from "./internal/dom.ts"
import { fragment, keyed, portal as portalTo } from "./internal/element.ts"
import type { Element } from "./internal/element.ts"
import { Frame, OverlayLayer } from "./internal/frame.ts"
import { fromCell, map } from "./internal/reactive.ts"
import type { Derived, Reactive } from "./internal/reactive.ts"
import { Hydrating, OnServer } from "./internal/server.ts"
import { recovering } from "./internal/inspect.ts"
import { asLive, isBuilt, refused } from "./internal/live.ts"
import { SlowAfter, child, component, partOf } from "./internal/viewParts.ts"
import type { Outside } from "./internal/viewParts.ts"
import type { ViewScope } from "./internal/viewScope.ts"

export type View<Props> = (props: Props) => Element

export type Component<Props, E = never, R = never> = {
  readonly [TypeId]: typeof TypeId
  readonly "~requirements"?: (requirements: R) => R
  readonly part: Part
  readonly mount: (props: Props) => Effect.Effect<Element, E, R | Scope.Scope>
} & ([E] extends [never] ? (props: Props) => Element : unknown)

export type Part = { readonly name: string; readonly at: string }

export type Built<Props, E = never, R = never> = (
  props: Props,
) => Effect.Effect<Element, E, R | Scope.Scope | ViewScope>

export type Mountable<Props, E = never, R = never> =
  | View<Props>
  | Component<Props, E, R>
  | Built<Props, E, R>

export { SlowAfter }

export type Plain<Props> = {
  readonly [K in keyof Props]: Props[K] extends Derived<infer A> ? A : Props[K]
}

export type Live<Props> = { readonly [K in keyof Props]: Props[K] | Derived<Props[K]> }

export function of<Props extends object>(
  draw: (props: Plain<NoInfer<Props>>) => Element,
  built?: true,
): View<Props>
export function of<Props>(draw: View<Props>, built?: true): View<Live<Props>>
export function of(draw: View<never>, built?: true): View<never> {
  if (built !== true && !isBuilt(draw)) throw refused("SPAR_VIEW_NOT_BUILT")

  return asLive(draw)
}

export const live = <A>(_value: A): Reactive<A> => {
  throw refused("SPAR_VIEW_NOT_BUILT")
}

export const count: (children: Element) => Reactive<number> = counted

export function mount<Props, E = never, R = never>(
  self: Mountable<Props, E, R>,
  props: Props,
): Effect.Effect<Element, E, Outside<R> | Scope.Scope>
export function mount<Props, E, R>(
  self: Mountable<Props, E, R>,
  props: Props,
): Effect.Effect<Element, E, R | Scope.Scope> {
  return child(self, props)
}

export const mapProps =
  <Outer, Props>(f: (outer: Outer) => Props) =>
  <E = never, R = never>(self: Mountable<Props, E, R>): Component<Outer, E, R> =>
    component(partOf(self), (outer) => child(self, f(outer)))

export const branch =
  <Props, E2 = never, R2 = never>(
    test: (props: Props) => boolean,
    other: Mountable<Props, E2, R2>,
  ) =>
  <E = never, R = never>(self: Mountable<Props, E, R>): Component<Props, E | E2, R | R2> =>
    component<Props, E | E2, R | R2>(partOf(self), (props) =>
      test(props) ? child(other, props) : child(self, props),
    )

export const crash =
  <R2 = never>(fallback: Mountable<{ readonly defect: unknown }, never, R2>) =>
  <Props, E = never, R = never>(self: Mountable<Props, E, R>): Component<Props, E, R | R2> =>
    component<Props, E, R | R2>(partOf(self), (props) =>
      Effect.catchDefect(child(self, props), (defect) =>
        Effect.andThen(report(defect, partOf(self)), child(fallback, { defect })),
      ),
    )

export const recover =
  <Err, R2 = never>(
    failure: Schema.Codec<Err, unknown>,
    handler: Mountable<{ readonly error: Err }, never, R2>,
  ) =>
  <Props, E = never, R = never>(self: Mountable<Props, E | Err, R>) =>
    component(partOf(self), (props: Props) =>
      child(self, props).pipe(
        Effect.tap(() =>
          Effect.sync(() => recovering(String(Reflect.get(failure, "name")), partOf(handler).name)),
        ),
        Effect.catchIf(
          (error: E | Err): error is Err => Schema.is(failure)(error),
          (error) => child(handler, { error }),
        ),
      ),
    )

type Shown = { readonly key: string; readonly element: Element }

const waitsForContent = Effect.gen(function* () {
  const onServer = yield* OnServer
  const hydrating = yield* Hydrating

  return onServer || hydrating.read()
})

export const pending =
  <Props>(placeholder: Mountable<Props>) =>
  <R = never>(self: Mountable<Props, never, R>): Component<Props, never, R> =>
    component(
      partOf(self),
      Effect.fnUntraced(function* (props: Props) {
        const settled = yield* waitsForContent
        if (settled) return yield* child(self, props)

        const waiting = yield* child(placeholder, props)
        const current = Cell.make<Shown>({ key: "pending", element: waiting })

        yield* Effect.forkScoped(
          child(self, props).pipe(
            Effect.flatMap((element) =>
              Effect.sync(() => current.write({ key: "ready", element })),
            ),
            Effect.tapDefect(report),
          ),
        )

        return keyed({
          kind: "mounted",
          items: map(fromCell(current), (shown) => [shown]),
          key: (shown: Shown) => shown.key,
          mount: (_key, shown) => Effect.map(shown.get, (now) => now.element),
        })
      }),
    )

type Needs<Loaded> = Loaded extends {
  readonly "~requirements"?: (requirements: infer R) => unknown
}
  ? R
  : Loaded extends (props: never) => Effect.Effect<Element, never, infer R>
    ? R
    : never

export function split<Props, Loaded>(
  placeholder: Mountable<Props>,
  load: () => Promise<Loaded & Mountable<Props, never, Outside<Needs<NoInfer<Loaded>>>>>,
): Component<Props, never, Outside<Needs<Loaded>>>
export function split<Props, R>(
  placeholder: Mountable<Props>,
  load: () => Promise<Mountable<Props, never, R>>,
): Component<Props, never, R> {
  return pending(placeholder)(
    component(partOf(placeholder), (props: Props) =>
      Effect.flatMap(
        Effect.promise(() => load()),
        (loaded) => child(loaded, props),
      ),
    ),
  )
}

export const provide =
  <Provided, EL, RL>(layer: Layer.Layer<Provided, EL, RL>) =>
  <Props, E = never, R = never>(
    self: Mountable<Props, E, R>,
  ): Component<Props, E | EL, Exclude<R, Provided | Scope.Scope> | RL> =>
    component(partOf(self), (props) =>
      Effect.flatMap(Effect.scope, (scope) =>
        Effect.flatMap(Layer.buildWithScope(Layer.fresh(layer), scope), (built) =>
          Effect.provide(child(self, props), Context.add(built, Scope.Scope, scope)),
        ),
      ),
    )

export const portal = <Props, E = never, R = never>(
  self: Mountable<Props, E, R>,
): Component<Props, E, Exclude<R, OverlayLayer> | Frame> =>
  component(
    partOf(self),
    Effect.fnUntraced(function* (props: Props) {
      const onServer = yield* OnServer
      if (onServer) return fragment([])

      const frame = yield* Frame
      const layer = yield* Effect.acquireRelease(
        Effect.sync(() => Dom.addLayer(frame.overlays)),
        (element) => Effect.sync(() => element.remove()),
      )
      const content = yield* Effect.provideService(child(self, props), OverlayLayer, {
        element: layer,
      })

      return portalTo(layer, content)
    }),
  )
