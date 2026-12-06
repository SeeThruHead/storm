import { Schema } from "effect"
import { Props } from "spar"

export const Content = Schema.Union([
  Props.Element,
  Schema.String,
  Schema.Array(Schema.Union([Props.Element, Schema.String]))
])
