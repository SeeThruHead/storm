import { Effect } from "effect"
import { View } from "spar"
import { define, noEvents } from "../shell/Component.ts"
import { Columns, sized } from "../shell/Layout.ts"
import { Mount } from "../shell/Mount.tsx"

export const ColumnsLayout = define({
  name: "storm/columns",
  options: Columns,
  publishes: noEvents,
  view: Effect.fn("ColumnsLayout")(
    (props: { readonly options: Columns }) => Effect.succeed({ columns: props.options.columns }),
    Effect.map(
      View.of((props) => (
        <div class="columns">
          {props.columns.map((column) => (
            <section key={column.name} class="column" aria-label={column.name} style={{ flex: sized(column.width) }}>
              {column.slots.map((slot) => (
                <div
                  key={`${slot.name} ${slot.fill.component}`}
                  class="slot"
                  data-slot={slot.name}
                  style={{ flex: sized(slot.height) }}
                >
                  <Mount placement={View.live(slot.fill)} />
                </div>
              ))}
            </section>
          ))}
        </div>
      ))
    )
  )
})
