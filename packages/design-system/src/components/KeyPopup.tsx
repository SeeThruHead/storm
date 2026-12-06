import { Schema } from "effect"
import { Props } from "spar"

export const NextKey = Schema.Struct({ press: Schema.String, keys: Schema.String, label: Schema.String })

export type NextKey = typeof NextKey.Type

export const KeyGroup = Schema.Struct({ name: Schema.String, keys: Schema.Array(NextKey) })

export type KeyGroup = typeof KeyGroup.Type

export const KeyPopup = Props.view({
  prefix: Schema.String,
  groups: Schema.Array(KeyGroup),
  onKey: Props.Callback(Schema.String)
})(({ prefix, groups, onKey }) => (
  <div class="leader" role="dialog" aria-label={`${prefix} keys`}>
    <div class="leader-top">
      <span class="leader-tag">{prefix}</span>
      <span class="strong">then a key</span>
      <span class="muted">Esc or any other key closes</span>
    </div>
    <div class="leader-grid">
      {groups.map((group) => (
        <section key={group.name} class="leader-col" aria-label={group.name}>
          <h3>{group.name}</h3>
          {group.keys.map((key) => (
            <button key={key.press} type="button" class="leader-row" onClick={onKey(key.press)}>
              <kbd>{key.keys}</kbd>
              <span>{key.label}</span>
            </button>
          ))}
        </section>
      ))}
    </div>
  </div>
))
