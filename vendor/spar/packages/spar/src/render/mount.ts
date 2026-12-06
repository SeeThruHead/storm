import { Effect, Layer } from "effect"
import { clearedAfter, drawnOn, pageIn, runOn } from "./internal/mounting.ts"
import { live } from "./internal/rendererIn.ts"
import { child, rooted } from "./internal/viewParts.ts"
import type { AtRoot } from "./internal/viewParts.ts"
import * as Renderer from "./Renderer.ts"
import type { Mountable } from "./View.ts"

type Options<R, LayerError> = {
  readonly target: HTMLElement
  readonly layer: Layer.Layer<NoInfer<AtRoot<R>>, LayerError>
}

export const mount = <R = never, LayerError = never>(
  component: Mountable<Readonly<Record<string, never>>, never, R>,
  { target, layer }: Options<R, LayerError>,
): Effect.Effect<never, LayerError> => {
  const app = Effect.flatMap(
    Effect.all({ scope: Effect.scope, renderer: live }),
    ({ scope, renderer }) => {
      const page = pageIn(renderer, scope, undefined)

      return child(component, {}).pipe(
        drawnOn(page),
        Effect.andThen(clearedAfter(page)),
        runOn(page),
        Effect.andThen(Effect.never),
      )
    },
  )

  return app.pipe(
    Effect.provide(Layer.merge(rooted<R, never, LayerError>(layer), Renderer.dom(target))),
    Effect.scoped,
  )
}
