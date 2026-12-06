import { Reactive } from "spar"
import type { Element } from "spar"

export const TeaView = ({ name }: { readonly name: Reactive.Reactive<string> }) => (
  <output aria-label="Tea">{name}</output>
)

export const ShelfView = ({ page }: { readonly page: Element }) => <main>{page}</main>

export const NothingView = ({ path }: { readonly path: string }) => <p>{path}</p>
