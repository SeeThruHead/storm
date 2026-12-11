import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { Placed, placed, register, withOptions } from "../shell/Component.ts"
import { Columns, sized } from "../shell/Layout.ts"
import type { Column, Slot } from "../shell/Layout.ts"

const SlotBox = <M>(h: Html.H<M>, slot: Slot) =>
  h.div
    .key(`${slot.name} ${slot.fill.component}`)
    .class("slot")
    .attr("data-slot", slot.name)
    .style({ flex: sized(slot.height) })
    .children(placed(h, slot.fill))

const ColumnBox = <M>(h: Html.H<M>, column: Column) =>
  h.section
    .key(column.name)
    .class("column")
    .attr("aria-label", column.name)
    .style({ flex: sized(column.width) })
    .children(column.slots.map((slot) => SlotBox(h, slot)))

export const ColumnsLayout = Html.component({
  name: "ColumnsLayout",
  props: Placed,
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: {},
  view: (h) =>
    withOptions(h, { name: "storm/columns", options: Columns, given: h.props.options }, ({ columns }) =>
      h.div.class("columns").children(columns.map((column) => ColumnBox(h, column)))
    )
})

export const columnsLayout = register("storm/columns", ColumnsLayout)
