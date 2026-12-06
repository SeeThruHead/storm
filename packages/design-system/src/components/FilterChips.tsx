import { Schema } from "effect"
import { Props } from "spar"

export const Choice = Schema.Struct({ value: Schema.String, label: Schema.String })

export type Choice = typeof Choice.Type

export const FilterChips = Props.view({
  label: Schema.String,
  choices: Schema.Array(Choice),
  current: Schema.String,
  onPick: Props.Callback(Schema.String)
})(({ label, choices, current, onPick }) => (
  <div class="seg" role="group" aria-label={label}>
    {choices.map((choice) => (
      <button
        key={choice.value}
        type="button"
        aria-pressed={String(current === choice.value)}
        onClick={onPick(choice.value)}
      >
        {choice.label}
      </button>
    ))}
  </div>
))
