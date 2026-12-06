import { Effect, Option } from "effect"
import type { Scope } from "effect"
import { ActionScope } from "./actionScope.ts"
import * as Cell from "./cell.ts"
import * as Dom from "./dom.ts"
import type { Element } from "./element.ts"
import { Frame } from "./frame.ts"
import { renderInto } from "./render.ts"
import { Hydrating } from "./server.ts"
import type { Live } from "../Renderer.ts"

export type Page = {
  readonly renderer: Live
  readonly scope: Scope.Scope
  readonly claim: Dom.Cursor | undefined
  readonly hydrating: Cell.Cell<boolean>
}

export const pageIn = (
  renderer: Live,
  scope: Scope.Scope,
  claim: Dom.Cursor | undefined,
): Page => ({ renderer, scope, claim, hydrating: Cell.make(claim !== undefined) })

export const drawnOn =
  ({ renderer, claim, hydrating }: Page) =>
  <E, R>(element: Effect.Effect<Element, E, R>) =>
    element.pipe(
      Effect.flatMap((drawn) =>
        renderInto(drawn, { parent: renderer.target, before: null, namespace: "html" }, claim),
      ),
      Effect.andThen(
        Effect.sync(() => {
          hydrating.write(false)
          Option.map(Option.fromNullishOr(claim), (cursor) => Dom.dropRest(cursor, null))
        }),
      ),
    )

export const clearedAfter = ({ renderer }: Page): Effect.Effect<void, never, Scope.Scope> =>
  Effect.addFinalizer(() => Effect.sync(() => Dom.clear(renderer.target)))

export const runOn =
  ({ renderer, scope, hydrating }: Page) =>
  <A, E, R>(page: Effect.Effect<A, E, R>) =>
    page.pipe(
      Effect.provideService(Hydrating, hydrating),
      Effect.provideService(ActionScope, scope),
      Effect.provideService(Frame, { target: renderer.target, overlays: renderer.overlays }),
    )
