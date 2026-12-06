import { Handle, Overlay } from "spar"
import type { Action, Element } from "spar"

export const DialogView = ({
  title,
  close,
  onClose,
  onConfirm,
  confirm,
}: {
  readonly title: string
  readonly close: Handle.Handle
  readonly onClose: Action
  readonly onConfirm: Action
  readonly confirm: Element
}) => (
  <div role="dialog" aria-modal="true" aria-label={title}>
    <button ref={close} onClick={onClose}>
      Close {title}
    </button>
    <button onClick={onConfirm}>Ask to confirm</button>
    {confirm}
  </div>
)

export const ConfirmView = ({ onClose }: { readonly onClose: Action }) => (
  <div role="alertdialog" aria-modal="true" aria-label="Are you sure?">
    <button onClick={onClose}>Yes</button>
  </div>
)

export const EnteredView = ({
  field,
  close,
}: {
  readonly field: Handle.Handle
  readonly close: Handle.Handle
}) => (
  <div role="dialog" aria-label="Entered">
    <button ref={close}>Close</button>
    <input ref={field} aria-label="Field" />
  </div>
)

export const OpeningView = ({
  onOpen,
  panel,
}: {
  readonly onOpen: Action
  readonly panel: Element
}) => (
  <div>
    <button onClick={onOpen}>Open</button>
    {panel}
  </div>
)

export const MenuView = ({
  place,
  onPick,
}: {
  readonly place: Overlay.Placement
  readonly onPick: Action
}) => (
  <ul role="menu" aria-label="More" style={place}>
    <li role="none">
      <button role="menuitem" onClick={onPick}>
        Rename
      </button>
    </li>
  </ul>
)

export const PageView = ({
  more,
  onOpenDialog,
  onOpenMenu,
  dialog,
  menu,
}: {
  readonly more: Handle.Handle
  readonly onOpenDialog: Action
  readonly onOpenMenu: Action
  readonly dialog: Element
  readonly menu: Element
}) => (
  <main>
    <button onClick={onOpenDialog}>Open settings</button>
    <button ref={more} onClick={onOpenMenu}>
      More
    </button>
    <p>Somewhere else on the page</p>
    {dialog}
    {menu}
  </main>
)
