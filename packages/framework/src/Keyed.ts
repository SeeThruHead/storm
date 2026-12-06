import { Context, Schema } from "effect"
import * as Action from "./Action.ts"
import { KeyReused } from "./KeyReused.ts"

export const KeyedBy = Context.Reference<string | undefined>("@storm/framework/Keyed/KeyedBy", {
  defaultValue: () => undefined
})

export const command = <
  const Tag extends string,
  const Fields extends Schema.Struct.Fields,
  Success extends Schema.Top,
  Error extends Schema.Top
>(
  tag: Tag,
  contract: Action.Contract<Schema.Struct<Fields>, Success, Error> & { readonly keyedBy: keyof Fields & string }
) =>
  Action.command(tag, {
    description: contract.description,
    payload: contract.payload,
    success: Schema.brand("KeptOnce")(contract.success),
    error: Schema.Union([contract.error, KeyReused])
  }).annotate(KeyedBy, contract.keyedBy)
