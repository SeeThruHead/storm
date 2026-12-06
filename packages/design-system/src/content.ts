import { Schema } from "effect"
import { Props } from "spar"

const Piece = Schema.Union([Props.Element, Schema.String, Props.Reactive(Schema.String)])

export const Content = Schema.Union([Piece, Schema.Array(Piece)])
