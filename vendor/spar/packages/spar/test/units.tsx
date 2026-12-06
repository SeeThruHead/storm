import { Reactive, Router } from "spar"
import type { Action, Element } from "spar"

export const TallyView = ({
  label,
  count,
  onAdd,
}: {
  readonly label: string
  readonly count: Reactive.Reactive<number>
  readonly onAdd: Action
}) => (
  <p>
    <output aria-label={`${label} count`}>{count}</output>
    <button type="button" onClick={onAdd}>
      Add to {label}
    </button>
  </p>
)

export const PairView = ({
  first,
  second,
}: {
  readonly first: Element
  readonly second: Element
}) => (
  <section>
    {first}
    {second}
  </section>
)

export const OrdersView = ({
  status,
  count,
}: {
  readonly status: Reactive.Reactive<string>
  readonly count: Reactive.Reactive<number>
}) => (
  <p>
    <output aria-label="Orders status">{status}</output>
    <output aria-label="Orders count">{count}</output>
  </p>
)

export const FeedView = ({
  items,
  state,
  more,
  onMore,
}: {
  readonly items: Reactive.Reactive<string>
  readonly state: Reactive.Reactive<string>
  readonly more: Reactive.Reactive<string>
  readonly onMore: Action
}) => (
  <p>
    <output aria-label="Feed items">{items}</output>
    <output aria-label="Feed state">{state}</output>
    <output aria-label="Feed more">{more}</output>
    <button type="button" onClick={onMore}>
      More
    </button>
  </p>
)

export const ShelfView = ({ orders }: { readonly orders: Element }) => <section>{orders}</section>

export const MarkView = ({
  marked,
  rows,
}: {
  readonly marked: Reactive.Reactive<boolean>
  readonly rows: Element
}) => (
  <section>
    <p aria-label="mark" class={{ on: marked }}>
      mark
    </p>
    <ul>{rows}</ul>
  </section>
)

export const LineView = ({ text }: { readonly text: Reactive.Reactive<string> }) => <li>{text}</li>

export const DoorView = ({ orders }: { readonly orders: Router.Link }) => (
  <main>
    <h1>Home</h1>
    <a
      href={orders.href}
      onClick={orders.onClick}
      onPointerenter={orders.onIntent}
      onFocus={orders.onIntent}
    >
      Orders of 7
    </a>
  </main>
)

export const HallView = ({ page }: { readonly page: Element }) => <div>{page}</div>
