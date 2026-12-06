import { Schema } from "effect"
import { Props, UiState } from "spar"

const HintView = ({ text }: { readonly text: string }) => <p>{text}</p>

export const DeskView = Props.view({
  count: Schema.Finite,
  draft: Props.State(Schema.String),
  onAdd: Props.Action,
  onGo: Props.Action,
})(({ count, draft, onAdd, onGo }) => (
  <main>
    <HintView text="Type a note" />
    <output aria-label="Count">{count}</output>
    <input
      aria-label="Draft"
      value={draft}
      onInput={(event) => UiState.set(draft, event.currentTarget.value)}
    />
    <button onClick={onAdd}>Add</button>
    <button onClick={onGo}>Go</button>
  </main>
))
