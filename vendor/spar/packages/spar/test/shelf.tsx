import { Reactive, UiState } from "spar"
import type { Action } from "spar"

export const ShelfView = ({
  items,
  note,
  onAdd,
}: {
  readonly items: Reactive.Reactive<ReadonlyArray<string>>
  readonly note: UiState.UiState<string>
  readonly onAdd: Action
}) => (
  <section>
    <output aria-label="Items">{Reactive.map(items, (all) => all.join(", "))}</output>
    <input
      aria-label="Note"
      value={note}
      onInput={(event) => UiState.set(note, event.currentTarget.value)}
    />
    <button onClick={onAdd}>Add tea</button>
  </section>
)
