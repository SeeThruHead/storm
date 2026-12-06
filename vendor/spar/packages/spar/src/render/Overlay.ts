import { Effect, Function, Option, Predicate, Stream, SubscriptionRef } from "effect"
import type { Schema } from "effect"
import * as Handle from "./Handle.ts"
import type { Action } from "./internal/action.ts"
import * as Dom from "./internal/dom.ts"
import { Frame, OverlayLayer } from "./internal/frame.ts"
import { HandleTypeId, withNode } from "./internal/handle.ts"
import { events, listen } from "./internal/listen.ts"
import type { Source } from "./internal/listen.ts"
import { fromStream, map } from "./internal/reactive.ts"
import type { Reactive } from "./internal/reactive.ts"
import { ViewScope } from "./internal/viewScope.ts"
import * as Props from "./internal/props.ts"

export type { OverlayLayer } from "./internal/frame.ts"

export type DismissReason = "escape" | "outside"

export type Dismiss = Action | ((reason: DismissReason) => Action)

const told = (onDismiss: Dismiss, reason: DismissReason): Action =>
  Predicate.isFunction(onDismiss) ? onDismiss(reason) : onDismiss

const onEscape = (overlays: HTMLElement, layer: HTMLElement, onDismiss: Dismiss) =>
  listen(layer.ownerDocument, "keydown", (event: Event): Action => {
    if (!Dom.isKey(layer, event, "Escape")) return []
    if (!Dom.isTopLayer(overlays, layer)) return []

    return told(onDismiss, "escape")
  })

const takeFocus = (layer: HTMLElement, node: Dom.Host): void => {
  if (Dom.holds(layer, Dom.focusedIn(layer))) return

  Dom.focusInPlace(node)
}

const insideAtOnce = (layer: HTMLElement, handle: Handle.Handle): Effect.Effect<void> =>
  Effect.callback((resume) => {
    const watching = new (Dom.pageOf(layer).MutationObserver)(() =>
      Option.toArray(SubscriptionRef.getUnsafe(handle[HandleTypeId]))
        .filter((node) => Dom.holds(layer, node))
        .forEach((node) => {
          takeFocus(layer, node)
          resume(Effect.void)
        }),
    )

    watching.observe(layer, { childList: true, subtree: true })

    return Effect.sync(() => watching.disconnect())
  })

const intoView = (node: Dom.Host): void => {
  if (Dom.focusedIn(node) !== node) return

  Dom.scrollIntoView(node)
}

export const initialFocus = Effect.fnUntraced(function* (handle: Handle.Handle) {
  yield* ViewScope

  const layer = yield* OverlayLayer

  yield* Effect.forkScoped(
    Effect.raceFirst(
      insideAtOnce(layer.element, handle),
      withNode(handle, (node) => takeFocus(layer.element, node)),
    ).pipe(
      Effect.andThen(Dom.nextFrame(layer.element)),
      Effect.andThen(withNode(handle, intoView)),
    ),
    { startImmediately: true },
  )
})

export const modal = Effect.fnUntraced(function* (options: {
  readonly onDismiss: Dismiss
  readonly initialFocus?: Handle.Handle
}) {
  yield* ViewScope

  const frame = yield* Frame
  const layer = yield* OverlayLayer

  yield* Effect.acquireRelease(
    Effect.sync(() => Dom.openModal(frame, layer.element)),
    (restore) => Effect.sync(restore),
  )
  yield* onEscape(frame.overlays, layer.element, options.onDismiss)
  yield* listen(layer.element.ownerDocument, "keydown", (event: Event): Action => {
    Dom.keepTabInside(layer.element, event)

    return []
  })
  yield* Option.match(Option.fromNullishOr(options.initialFocus), {
    onNone: () => Effect.forkScoped(Effect.sync(() => takeFocus(layer.element, layer.element))),
    onSome: initialFocus,
  })
})

const anchorNodes = (anchor: Handle.Handle | undefined): ReadonlyArray<Node> =>
  Option.toArray(Option.fromNullishOr(anchor)).flatMap((handle) =>
    Option.toArray(SubscriptionRef.getUnsafe(handle[HandleTypeId])),
  )

const layersFrom = (overlays: HTMLElement, layer: HTMLElement): ReadonlyArray<Element> => {
  const layers = [...overlays.children]

  return layers.slice(layers.indexOf(layer))
}

export const dismissable = Effect.fnUntraced(function* (options: {
  readonly onDismiss: Dismiss
  readonly anchor?: Handle.Handle
}) {
  yield* ViewScope

  const frame = yield* Frame
  const layer = yield* OverlayLayer

  yield* onEscape(frame.overlays, layer.element, options.onDismiss)
  yield* listen(layer.element.ownerDocument, "pointerdown", (event: Event): Action => {
    const inside = [...layersFrom(frame.overlays, layer.element), ...anchorNodes(options.anchor)]
    if (inside.some((node) => Dom.holds(node, event.target))) return []

    return told(options.onDismiss, "outside")
  })
})

export type Placement = {
  readonly position: "fixed"
  readonly left: Reactive<string | null>
  readonly right: Reactive<string | null>
  readonly top: Reactive<string | null>
  readonly bottom: Reactive<string | null>
  readonly minWidth: Reactive<string>
  readonly maxWidth: string
  readonly maxHeight: Reactive<string>
}

export const Placement: Schema.declare<Placement> = Props.kind(
  (value): value is Placement =>
    Predicate.hasProperty(value, "position") && Predicate.hasProperty(value, "maxHeight"),
  Props.named("placement"),
)

const corner: Dom.Box = { x: 0, y: 0, width: 0, height: 0 }

const viewportMoves = (page: Dom.Page): Source<Event> => ({
  add: (listener) => {
    page.addEventListener("resize", listener)
    page.addEventListener("scroll", listener, true)
  },
  remove: (listener) => {
    page.removeEventListener("resize", listener)
    page.removeEventListener("scroll", listener, true)
  },
})

const margin = 8

type Seen = { readonly box: Dom.Box; readonly width: number; readonly height: number }

const spaceBelow = ({ box, height }: Seen): number => height - (box.y + box.height)

const fitsBelow = (seen: Seen): boolean => spaceBelow(seen) >= seen.box.y

const room = (seen: Seen): number => (fitsBelow(seen) ? spaceBelow(seen) : seen.box.y)

const spaceRight = ({ box, width }: Seen): number => width - (box.x + box.width)

const startsLeft = (seen: Seen): boolean => seen.box.x <= spaceRight(seen)

export type Side = "below" | "beside"

type Placing = Pick<Placement, "left" | "right" | "top" | "bottom" | "minWidth" | "maxHeight">

const goesRight = (seen: Seen): boolean => spaceRight(seen) >= seen.box.x

const goesDown = ({ box, height }: Seen): boolean => height - box.y >= box.y + box.height

const heightBeside = (seen: Seen): number =>
  goesDown(seen) ? seen.height - seen.box.y : seen.box.y + seen.box.height

const besideOf = (seen: Reactive<Seen>): Placing => ({
  left: map(seen, (now) => (goesRight(now) ? `${now.box.x + now.box.width}px` : null)),
  right: map(seen, (now) => (goesRight(now) ? null : `${now.width - now.box.x}px`)),
  top: map(seen, (now) => (goesDown(now) ? `${now.box.y}px` : null)),
  bottom: map(seen, (now) =>
    goesDown(now) ? null : `${now.height - (now.box.y + now.box.height)}px`,
  ),
  minWidth: map(seen, () => "0px"),
  maxHeight: map(seen, (now) => `${Math.max(heightBeside(now) - margin, 0)}px`),
})

const belowOf = (seen: Reactive<Seen>): Placing => ({
  left: map(seen, (now) => (startsLeft(now) ? `${Math.max(now.box.x, margin)}px` : null)),
  right: map(seen, (now) => (startsLeft(now) ? null : `${Math.max(spaceRight(now), margin)}px`)),
  top: map(seen, (now) => (fitsBelow(now) ? `${now.box.y + now.box.height}px` : null)),
  bottom: map(seen, (now) => (fitsBelow(now) ? null : `${now.height - now.box.y}px`)),
  minWidth: map(seen, (now) => `${now.box.width}px`),
  maxHeight: map(seen, (now) => `${Math.max(room(now) - margin, 0)}px`),
})

export const position = Effect.fnUntraced(function* (anchor: Handle.Handle, side: Side = "below") {
  const frame = yield* Frame
  const page = Dom.pageOf(frame.target)
  const measured = Effect.map(Handle.measure(anchor), (box): Seen => ({
    box: Option.getOrElse(box, () => corner),
    width: page.innerWidth,
    height: page.innerHeight,
  }))
  const first = yield* measured
  const seen = yield* fromStream(
    first,
    Stream.mapEffect(events(viewportMoves(page), Function.constVoid), () => measured),
  )
  const placement: Placement = {
    position: "fixed",
    ...(side === "beside" ? besideOf(seen) : belowOf(seen)),
    maxWidth: `calc(100vw - ${margin * 2}px)`,
  }

  return placement
})
