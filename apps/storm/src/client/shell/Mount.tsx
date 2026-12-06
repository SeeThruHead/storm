import { Effect } from "effect"
import { Props, compose, withEffectProps, withProps } from "spar"
import type { Reactive } from "spar"
import { Placement } from "./Layout.ts"
import { Sdk } from "./Sdk.ts"

export const Mount = compose(
  withProps({ placement: Props.Reactive(Placement) }),
  withEffectProps(
    Effect.fnUntraced(function* (props: { readonly placement: Reactive.Reactive<Placement> }) {
      const sdk = yield* Sdk
      const placement = yield* props.placement.get
      return { body: yield* sdk.components.mount(placement) }
    })
  )
)((props) => <>{props.body}</>)
