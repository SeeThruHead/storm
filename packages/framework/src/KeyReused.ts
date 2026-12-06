import { Schema } from "effect"

export class KeyReused extends Schema.TaggedError<KeyReused, { readonly brand: unique symbol }>()("KeyReused", {
  message: Schema.NonEmptyString
}) {}
