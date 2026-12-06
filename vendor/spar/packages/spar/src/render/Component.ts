import type { Effect } from "effect"
import { noteHere, noting } from "./internal/known.ts"
import type { View } from "./View.ts"

export const using =
  (services: ReadonlyArray<string>) =>
  <A, E, R>(built: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    noting({ services })(built)

export const seeing =
  <Props>(view: View<Props>): View<Props> =>
  (props) => {
    noteHere({ built: props })

    return view(props)
  }
