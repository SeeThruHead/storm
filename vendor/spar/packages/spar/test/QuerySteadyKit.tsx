import type { Reactive } from "spar"

export const PagesView = (props: { readonly rooms: Reactive.Reactive<string> }) => (
  <output aria-label="Rooms">{props.rooms}</output>
)
