import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"

export const Heard = UiSchema.TaggedEnum({
  Noted: { what: Schema.String },
  Toggled: {}
})

export type Heard = typeof Heard.Type

export const Model = Schema.Struct({ noted: Schema.Array(Schema.String), on: Schema.Boolean })

export type Model = typeof Model.Type

export const noted = (what: string): Heard => Heard.Noted({ what })

export const toggled: Heard = Heard.Toggled()

export const example = (view: (h: Html.H<Heard>, model: Model) => View.Content<Heard>, on: boolean = false) =>
  Html.component({ name: "Example", model: Model, message: Heard }).make({
    init: () => ({ noted: [], on }),
    update: {
      Noted: ($, { what }) => $.evolve({ noted: (all) => [...all, what] }),
      Toggled: ($) => $.evolve({ on: (now) => !now })
    },
    view
  })
