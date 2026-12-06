import { Effect, Schema, pipe } from "effect"
import { Overlay, Props, View } from "spar"
import type { Action, Element } from "spar"
import { Content } from "../content.ts"

export const Dialog = pipe(
  Effect.fn("Dialog")(
    function* (props: {
      readonly title: string
      readonly onClose: Action
      readonly children: Element | ReadonlyArray<Element | string> | string
    }) {
      yield* Overlay.modal({ onDismiss: props.onClose })

      return { title: props.title, children: props.children }
    },
    Effect.map(
      View.of((props) => (
        <div class="overlay">
          <div class="dialog" role="dialog" aria-modal="true" aria-label={props.title}>
            <h2>{props.title}</h2>
            {props.children}
          </div>
        </div>
      ))
    ),
    Props.of({ title: Schema.String, onClose: Props.Action, children: Content })
  ),
  View.portal
)

export const DialogFoot = Props.view({ children: Content })(({ children }) => <div class="dialog-foot">{children}</div>)
