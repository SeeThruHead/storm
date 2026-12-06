import { Reactive, UiState } from "spar"
import type { Action, Element } from "spar"
import { Schema } from "effect"

export const Item = Schema.Struct({ id: Schema.String, label: Schema.String })

export type Item = typeof Item.Type

export const ItemView = ({ item }: { readonly item: Reactive.Reactive<Item> }) => (
  <li>{Reactive.map(item, (current) => current.label)}</li>
)

export const BoardView = ({
  total,
  rows,
  onAdd,
}: {
  readonly total: Reactive.Reactive<number>
  readonly rows: Element
  readonly onAdd: Action
}) => (
  <section aria-label="Board">
    <output aria-label="Total">{total}</output>
    <button onClick={onAdd}>Add item</button>
    <ul aria-label="Items">{rows}</ul>
  </section>
)

export const DetailsView = ({ note }: { readonly note: string }) => <p role="note">{note}</p>

export const DisclosureView = ({
  open,
  details,
}: {
  readonly open: UiState.UiState<boolean>
  readonly details: Element
}) => (
  <section aria-label="Disclosure">
    <button onClick={UiState.update(open, (shown) => !shown)}>Toggle details</button>
    {details}
  </section>
)

export const LoadingView = ({ id }: { readonly id: string }) => <p role="status">Loading {id}</p>

export const LoadedView = ({ title }: { readonly title: string }) => <h2>{title}</h2>

const Failure = Schema.TaggedStruct("LoadFailed", { message: Schema.String })

export const FailedView = ({ error }: { readonly error: typeof Failure.Type }) => (
  <p role="alert">{error.message}</p>
)
