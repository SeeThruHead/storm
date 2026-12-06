import { Schema } from "effect"
import { For, Props, Reactive, compose, withProps } from "spar"

export const NextKey = Schema.Struct({ press: Schema.String, keys: Schema.String, label: Schema.String })

export type NextKey = typeof NextKey.Type

export const KeyGroup = Schema.Struct({ name: Schema.String, keys: Schema.Array(NextKey) })

export type KeyGroup = typeof KeyGroup.Type

const KeyColumn = compose(
  withProps({
    name: Props.Reactive(Schema.String),
    keys: Props.Reactive(Schema.Array(NextKey)),
    onKey: Props.Callback(Schema.String)
  })
)((props) => (
  <section class="leader-col" aria-label={props.name}>
    <h3>{props.name}</h3>
    <For each={props.keys} by={(key) => key.press}>
      {(key, press) => (
        <button type="button" class="leader-row" onClick={props.onKey(press)}>
          <kbd>{Reactive.map(key, (now) => now.keys)}</kbd>
          <span>{Reactive.map(key, (now) => now.label)}</span>
        </button>
      )}
    </For>
  </section>
))

export const KeyPopup = compose(
  withProps({
    prefix: Schema.String,
    groups: Props.Reactive(Schema.Array(KeyGroup)),
    onKey: Props.Callback(Schema.String)
  })
)((props) => (
  <div class="leader" role="dialog" aria-label={`${props.prefix} keys`}>
    <div class="leader-top">
      <span class="leader-tag">{props.prefix}</span>
      <span class="strong">then a key</span>
      <span class="muted">Esc or any other key closes</span>
    </div>
    <div class="leader-grid">
      <For each={props.groups} by={(group) => group.name}>
        {(group) => (
          <KeyColumn
            name={Reactive.map(group, (now) => now.name)}
            keys={Reactive.map(group, (now) => now.keys)}
            onKey={props.onKey}
          />
        )}
      </For>
    </div>
  </div>
))
