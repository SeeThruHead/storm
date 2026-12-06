import { Reactive } from "spar"
import type { Action, Element } from "spar"
import { Schema } from "effect"

export const Item = Schema.Struct({ id: Schema.String, label: Schema.String })

export type Item = typeof Item.Type

export const RowView = ({
  item,
  shared,
  marked,
  onPick,
}: {
  readonly item: Reactive.Reactive<Item>
  readonly shared: Reactive.Reactive<string>
  readonly marked: Reactive.Reactive<boolean>
  readonly onPick: Action
}) => (
  <li class={{ marked }}>
    <span>{Reactive.map(item, (current) => current.label)}</span>
    <em>{shared}</em>
    <button type="button" onClick={onPick}>
      Pick
    </button>
  </li>
)

export const ListView = ({
  rows,
  shared,
  picks,
  onMark,
}: {
  readonly rows: Element
  readonly shared: Reactive.Reactive<string>
  readonly picks: Reactive.Reactive<number>
  readonly onMark: Action
}) => (
  <section aria-label="Things">
    <p aria-label="Shared">{shared}</p>
    <output aria-label="Picks">{picks}</output>
    <button type="button" onClick={onMark}>
      Mark
    </button>
    <ul>{rows}</ul>
  </section>
)
