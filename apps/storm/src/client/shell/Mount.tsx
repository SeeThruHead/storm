import { Effect } from "effect"
import { View } from "spar"
import type { Reactive } from "spar"
import type { Placement } from "./Layout.ts"
import { Sdk } from "./Sdk.ts"

export const Mount = Effect.fn("Mount")(
  function* (props: { readonly placement: Reactive.Reactive<Placement> }) {
    const sdk = yield* Sdk
    const placement = yield* props.placement.get

    return { body: yield* sdk.components.mount(placement) }
  },
  Effect.map(View.of((props) => <>{props.body}</>))
)
