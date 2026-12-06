import { Schema } from "effect"
import { For, Props, Reactive, compose, withProps } from "spar"
import { Slice } from "../slices.ts"

export const SlicesSidebar = compose(withProps({ slices: Props.Reactive(Schema.Array(Slice)) }))((props) => (
  <nav class="slices" aria-label="Slices">
    <h2>Slices</h2>
    <ul>
      <For each={props.slices} by={(slice) => slice.name}>
        {(slice) => (
          <li>
            <a href={Reactive.map(slice, (now) => `#${now.name.toLowerCase()}`)}>
              {Reactive.map(slice, (now) => now.name)}
            </a>
          </li>
        )}
      </For>
    </ul>
  </nav>
))
