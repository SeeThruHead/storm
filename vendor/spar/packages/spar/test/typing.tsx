import { UiState } from "spar"
import type { Action, Handler } from "spar"

export const DraftView = ({
  text,
  onType,
  onLoad,
  onClear,
}: {
  readonly text: UiState.UiState<string>
  readonly onType: Handler<HTMLElementEventMap["input"]>
  readonly onLoad: Action
  readonly onClear: Action
}) => (
  <p>
    <input aria-label="Draft" value={text} onInput={onType} />
    <button type="button" onClick={onLoad}>
      Load
    </button>
    <button type="button" onClick={onClear}>
      Clear
    </button>
  </p>
)
