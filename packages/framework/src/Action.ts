import { Context, Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"

export type Kind = "query" | "command" | "stream"

export const Kind = Context.Reference<Kind>("@storm/framework/Action/Kind", { defaultValue: () => "query" })

export const Description = Context.Reference<string>("@storm/framework/Action/Description", {
  defaultValue: () => ""
})

export type Contract<Payload extends Schema.Top, Success extends Schema.Top, Error extends Schema.Top> = {
  readonly description: string
  readonly payload: Payload
  readonly success: Success
  readonly error: Error
}

export const query = <
  const Tag extends string,
  Payload extends Schema.Top,
  Success extends Schema.Top,
  Error extends Schema.Top
>(
  tag: Tag,
  contract: Contract<Payload, Success, Error>
) =>
  Rpc.make(tag, { payload: contract.payload, success: contract.success, error: contract.error })
    .annotate(Kind, "query")
    .annotate(Description, contract.description)

export const command = <
  const Tag extends string,
  Payload extends Schema.Top,
  Success extends Schema.Top,
  Error extends Schema.Top
>(
  tag: Tag,
  contract: Contract<Payload, Success, Error>
) =>
  Rpc.make(tag, { payload: contract.payload, success: contract.success, error: contract.error })
    .annotate(Kind, "command")
    .annotate(Description, contract.description)

export const stream = <
  const Tag extends string,
  Payload extends Schema.Top,
  Success extends Schema.Top,
  Error extends Schema.Top
>(
  tag: Tag,
  contract: Contract<Payload, Success, Error>
) =>
  Rpc.make(tag, { payload: contract.payload, success: contract.success, error: contract.error, stream: true })
    .annotate(Kind, "stream")
    .annotate(Description, contract.description)

export const group = RpcGroup.make

export type Described = {
  readonly tag: string
  readonly kind: Kind
  readonly description: string
}

export const describe = (action: Rpc.Any): Described => ({
  tag: action._tag,
  kind: Context.get(action.annotations, Kind),
  description: Context.get(action.annotations, Description)
})

export const catalogue = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>): ReadonlyArray<Described> =>
  Array.from(actions.requests.values(), describe)
