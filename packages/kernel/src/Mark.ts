import { Schema } from "effect"

export const Mark = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*$/)).pipe(Schema.brand("Mark"))

export type Mark = typeof Mark.Type
