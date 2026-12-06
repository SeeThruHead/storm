import { Schema } from "effect"
import { For, Props, Reactive, compose, withProps } from "spar"

export const Choice = Schema.Struct({ value: Schema.String, label: Schema.String })

export type Choice = typeof Choice.Type

export const FilterChips = compose(
  withProps({
    label: Schema.String,
    choices: Props.Reactive(Schema.Array(Choice)),
    current: Props.Reactive(Schema.String),
    onPick: Props.Callback(Schema.String)
  })
)((props) => (
  <div class="seg" role="group" aria-label={props.label}>
    <For each={props.choices} by={(choice) => choice.value}>
      {(choice, value) => (
        <button
          type="button"
          aria-pressed={Reactive.map(props.current, (now) => String(now === value))}
          onClick={props.onPick(value)}
        >
          {Reactive.map(choice, (now) => now.label)}
        </button>
      )}
    </For>
  </div>
))
