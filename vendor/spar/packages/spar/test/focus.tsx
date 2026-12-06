import { Handle, Reactive, UiState } from "spar"
import type { Action, Element } from "spar"

export const PickerView = (props: {
  readonly open: UiState.UiState<boolean>
  readonly trigger: Handle.Handle
  readonly onOpen: Action
  readonly options: Element
  readonly note: Reactive.Reactive<string>
  readonly onMeasure: Action
  readonly onFocusMissing: Action
  readonly onFocusQuietly: Action
}) => (
  <section aria-label="Picker">
    <button ref={props.trigger} aria-expanded={props.open} onClick={props.onOpen}>
      Pick a colour
    </button>
    {props.options}
    <button onClick={props.onMeasure}>Measure</button>
    <button onClick={props.onFocusMissing}>Focus something missing</button>
    <button onClick={props.onFocusQuietly}>Focus the picker without scrolling</button>
    <output aria-label="Note">{props.note}</output>
  </section>
)

export const OptionsView = ({
  first,
  onClose,
}: {
  readonly first: Handle.Handle
  readonly onClose: Action
}) => (
  <ul role="listbox" aria-label="Colours">
    <li>
      <button ref={first} role="option" onClick={onClose}>
        Red
      </button>
    </li>
  </ul>
)
