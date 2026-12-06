import { Effect, Schema } from "effect"
import { For, Props, Reactive, compose, withEffectProps, withProps } from "spar"
import { shownTicks } from "../rail/ticks.ts"

export const RailItem = Schema.Struct({ id: Schema.String, label: Schema.String, reply: Schema.String })

export type RailItem = typeof RailItem.Type

const Tick = Schema.Struct({ ...RailItem.fields, place: Schema.String, current: Schema.Boolean })

type Tick = typeof Tick.Type

const RailTick = compose(withProps({ tick: Props.Reactive(Tick), onJump: Props.Action }))((props) => (
  <span class="rail-slot">
    <button
      type="button"
      class="rail-tick"
      aria-current={Reactive.map(props.tick, (now) => String(now.current))}
      aria-label={Reactive.map(props.tick, (now) => now.place)}
      aria-describedby={Reactive.map(props.tick, (now) => `rail-card-${now.id}`)}
      onClick={props.onJump}
    >
      <span class="rail-mark" aria-hidden="true" />
    </button>
    <span class="rail-card" role="tooltip" id={Reactive.map(props.tick, (now) => `rail-card-${now.id}`)}>
      <span class="rail-prompt">{Reactive.map(props.tick, (now) => now.label)}</span>
      <span class="rail-reply" hidden={Reactive.map(props.tick, (now) => now.reply === "")}>
        {Reactive.map(props.tick, (now) => now.reply)}
      </span>
    </span>
  </span>
))

const ticksOf = ([items, active]: readonly [ReadonlyArray<RailItem>, string | null]): ReadonlyArray<Tick> => {
  const current = active ?? items.at(-1)?.id
  return shownTicks(items, current === undefined ? [] : [current]).map((item) => ({
    ...item,
    place: `Message ${items.indexOf(item) + 1} of ${items.length}: ${item.label}`,
    current: item.id === current
  }))
}

export const MessageRail = compose(
  withProps({
    items: Props.Reactive(Schema.Array(RailItem)),
    active: Props.Reactive(Schema.NullOr(Schema.String)),
    onJump: Props.Callback(Schema.String)
  }),
  withEffectProps(
    Effect.fnUntraced(function* (props: {
      readonly items: Reactive.Reactive<ReadonlyArray<RailItem>>
      readonly active: Reactive.Reactive<string | null>
    }) {
      const both = yield* Reactive.zip(props.items, props.active)
      return { ticks: Reactive.map(both, ticksOf) }
    })
  )
)((props) => (
  <nav class="rail" aria-label="Your messages">
    <For each={props.ticks} by={(tick) => tick.id}>
      {(tick, id) => <RailTick tick={tick} onJump={props.onJump(id)} />}
    </For>
  </nav>
))
