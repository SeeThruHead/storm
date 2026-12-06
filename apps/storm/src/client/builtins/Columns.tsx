import { Props, Reactive, compose, For, withHandlers, withProps } from "spar"
import { define, noEvents } from "../shell/Component.ts"
import { Column, Columns, sized } from "../shell/Layout.ts"
import type { Slot } from "../shell/Layout.ts"
import { Mount } from "../shell/Mount.tsx"

const ColumnHost = compose(withProps({ column: Props.Reactive(Column) }))((props) => (
  <section
    class="column"
    aria-label={Reactive.map(props.column, (now) => now.name)}
    style={{ flex: Reactive.map(props.column, (now) => sized(now.width)) }}
  >
    <For
      each={Reactive.map(props.column, (now) => now.slots)}
      by={(slot: Slot) => `${slot.name} ${slot.fill.component}`}
    >
      {(slot) => (
        <div
          class="slot"
          data-slot={Reactive.map(slot, (now) => now.name)}
          style={{ flex: Reactive.map(slot, (now) => sized(now.height)) }}
        >
          <Mount placement={Reactive.map(slot, (now) => now.fill)} />
        </div>
      )}
    </For>
  </section>
))

export const ColumnsLayout = define({
  name: "storm/columns",
  options: Columns,
  publishes: noEvents,
  view: compose(
    withProps({ options: Columns }),
    withHandlers((props: { readonly options: Columns }) => ({ columns: Reactive.succeed(props.options.columns) }))
  )((props) => (
    <div class="columns">
      <For each={props.columns} by={(column) => column.name}>
        {(column) => <ColumnHost column={column} />}
      </For>
    </div>
  ))
})
