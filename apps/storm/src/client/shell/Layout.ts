import { Schema } from "effect"

export const ComponentName = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*$/)).pipe(
  Schema.brand("ComponentName")
)

export type ComponentName = typeof ComponentName.Type

export const SlotName = Schema.NonEmptyString.pipe(Schema.brand("SlotName"))

export type SlotName = typeof SlotName.Type

export const ScreenName = Schema.NonEmptyString.pipe(Schema.brand("ScreenName"))

export type ScreenName = typeof ScreenName.Type

export const Placement = Schema.Struct({ component: ComponentName, options: Schema.optionalKey(Schema.Unknown) })

export type Placement = typeof Placement.Type

export const Screen = Schema.Struct({ name: ScreenName, root: Placement })

export type Screen = typeof Screen.Type

export const Extent = Schema.Union([
  Schema.Literal("fill"),
  Schema.Struct({ px: Schema.Int.check(Schema.isGreaterThan(0)) })
])

export type Extent = typeof Extent.Type

export const Slot = Schema.Struct({ name: SlotName, height: Extent, fill: Placement })

export type Slot = typeof Slot.Type

export const Column = Schema.Struct({ name: SlotName, width: Extent, slots: Schema.NonEmptyArray(Slot) })

export type Column = typeof Column.Type

export const Columns = Schema.Struct({ columns: Schema.NonEmptyArray(Column) })

export type Columns = typeof Columns.Type

export const sized = (extent: Extent): string => (extent === "fill" ? "1 1 0" : `0 0 ${extent.px}px`)
