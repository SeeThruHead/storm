import type { Html } from "effect/ui/html"
import { flag } from "../aria.ts"

export type Choice<V extends string = string> = { readonly value: V; readonly label: string }

export const FilterChips = <M, V extends string>(
  h: Html.H<M>,
  props: {
    readonly label: string
    readonly choices: ReadonlyArray<Choice<V>>
    readonly current: V
    readonly onPick: (value: V) => M
  }
) =>
  h.div
    .class("seg")
    .attrs({ role: "group", "aria-label": props.label })
    .children(
      props.choices.map((choice) =>
        h.button
          .key(choice.value)
          .attrs({ type: "button", "aria-pressed": flag(props.current === choice.value) })
          .on("click", props.onPick(choice.value))
          .children(choice.label)
      )
    )
