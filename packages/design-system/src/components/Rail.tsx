import { Schema } from "effect"
import { Props } from "spar"
import { shownTicks } from "../rail/ticks.ts"

export const RailItem = Schema.Struct({ id: Schema.String, label: Schema.String, reply: Schema.String })

export type RailItem = typeof RailItem.Type

type Tick = RailItem & { readonly place: string; readonly current: boolean }

const ticksOf = (items: ReadonlyArray<RailItem>, active: string | null): ReadonlyArray<Tick> => {
  const current = active ?? items.at(-1)?.id

  return shownTicks(items, current === undefined ? [] : [current]).map((item) => ({
    ...item,
    place: `Message ${items.indexOf(item) + 1} of ${items.length}: ${item.label}`,
    current: item.id === current
  }))
}

export const MessageRail = Props.view({
  items: Schema.Array(RailItem),
  active: Schema.NullOr(Schema.String),
  onJump: Props.Callback(Schema.String)
})(({ items, active, onJump }) => (
  <nav class="rail" aria-label="Your messages">
    {ticksOf(items, active).map((tick) => (
      <span key={tick.id} class="rail-slot">
        <button
          type="button"
          class="rail-tick"
          aria-current={String(tick.current)}
          aria-label={tick.place}
          aria-describedby={`rail-card-${tick.id}`}
          onClick={onJump(tick.id)}
        >
          <span class="rail-mark" aria-hidden="true" />
        </button>
        <span class="rail-card" role="tooltip" id={`rail-card-${tick.id}`}>
          <span class="rail-prompt">{tick.label}</span>
          <span class="rail-reply" hidden={tick.reply === ""}>
            {tick.reply}
          </span>
        </span>
      </span>
    ))}
  </nav>
))
