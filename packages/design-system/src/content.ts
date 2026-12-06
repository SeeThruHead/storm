import { Schema } from "effect"
import { Props } from "spar"

const Piece = Schema.Union([Props.Element, Schema.String, Schema.Null])

export const Content = Schema.Union([Piece, Schema.Array(Piece)])
