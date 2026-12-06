import { Schema } from "effect"

export const SliceName = Schema.NonEmptyString.pipe(Schema.brand("SliceName"))

export type SliceName = typeof SliceName.Type

export const Slice = Schema.Struct({ name: SliceName })

export type Slice = typeof Slice.Type

export const placeholderSlices: ReadonlyArray<Slice> = Schema.decodeSync(Schema.Array(Slice))([
  { name: "Storm" },
  { name: "Homelab" },
  { name: "Media" },
  { name: "Herdr" },
  { name: "UI" },
  { name: "Data" }
])
