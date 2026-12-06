import { Context, Effect, Layer } from "effect"
import { RpcClient, RpcSerialization } from "effect/rpc"
import type { RpcClientError } from "effect/rpc"
import { Backend } from "spar"
import { actions } from "../../contract.ts"
import type { Actions } from "../../contract.ts"

export class StormApi extends Context.Service<
  StormApi,
  { readonly call: RpcClient.RpcClient.Flat<Actions, RpcClientError.RpcClientError> }
>()("storm/client/StormApi") {
  static readonly layerHttp = (url: string) =>
    Layer.effect(
      StormApi,
      RpcClient.make(actions, { flatten: true }).pipe(Effect.map((call) => StormApi.of({ call })))
    ).pipe(
      Layer.provide(RpcClient.layerProtocolHttp({ url })),
      Layer.provide(RpcSerialization.layerNdjson),
      Layer.provide(Backend.layer)
    )
}
