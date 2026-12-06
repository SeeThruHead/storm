import { Effect, Schema, pipe } from "effect"
import { Overlay, Props, View, compose, withProps } from "spar"
import { Content } from "../content.ts"

const DialogView = View.make("DialogView", { title: Schema.String, children: Content }, ({ title, children }) => (
  <div class="overlay">
    <div class="dialog" role="dialog" aria-modal="true" aria-label={title}>
      <h2>{title}</h2>
      {children}
    </div>
  </div>
))

export const Dialog = pipe(
  compose(
    withProps({ title: Schema.String, onClose: Props.Action, children: Content }),
    Effect.fn("Dialog.open")(function* ({ title, onClose, children }) {
      yield* Overlay.modal({ onDismiss: onClose })

      return { title, children }
    })
  )(DialogView),
  View.portal
)

export const DialogFoot = View.make("DialogFoot", { children: Content }, ({ children }) => (
  <div class="dialog-foot">{children}</div>
))
