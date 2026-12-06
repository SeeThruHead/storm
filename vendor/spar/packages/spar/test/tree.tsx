import { Schema } from "effect"
import { Props } from "spar"
import type { Element, UiState } from "spar"

export const noteProps = {
  id: Schema.String,
  text: Props.State(Schema.String),
  onClear: Props.Action,
}

export const NoteView = Props.view(noteProps)(({ id, text, onClear }) => (
  <li>
    <output aria-label="Note">{text}</output>
    <button onClick={onClear}>Clear {id}</button>
  </li>
))

export const PanelView = ({ open }: { readonly open: UiState.UiState<boolean> }) => (
  <aside hidden={open}>Panel</aside>
)

export const BoardView = ({
  title,
  notes,
  always,
  sometimes,
}: {
  readonly title: UiState.UiState<string>
  readonly notes: Element
  readonly always: Element
  readonly sometimes: Element
}) => (
  <section>
    <h1>{title}</h1>
    <ul>{notes}</ul>
    {always}
    {sometimes}
  </section>
)

export const TwiceView = ({ first }: { readonly first: UiState.UiState<string> }) => <p>{first}</p>
