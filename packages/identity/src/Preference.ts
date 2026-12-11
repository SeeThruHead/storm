import { Schema } from "effect"

export const Theme = Schema.Literals(["dark", "light"])

export type Theme = typeof Theme.Type

export const Motion = Schema.Literals(["device", "reduce", "full"])

export type Motion = typeof Motion.Type

export const Preferences = Schema.Struct({
  theme: Schema.optionalKey(Theme),
  motion: Schema.optionalKey(Motion),
  performance: Schema.optionalKey(Schema.Boolean)
})

export type Preferences = typeof Preferences.Type

export class PreferencesUnsaved extends Schema.TaggedError<PreferencesUnsaved, { readonly brand: unique symbol }>()(
  "PreferencesUnsaved",
  { message: Schema.String }
) {}

export class PreferencesRefused extends Schema.TaggedError<PreferencesRefused, { readonly brand: unique symbol }>()(
  "PreferencesRefused",
  { message: Schema.String }
) {}
