import { Context, Effect, Layer } from "effect"
import { FetchHttpClient } from "effect/http"
import { RpcClient, RpcSerialization } from "effect/rpc"
import type { RpcClientError } from "effect/rpc"
import { Socket } from "effect/socket"
import { actions } from "../../contract.ts"
import type { Actions } from "../../contract.ts"

const socketTo = (url: string): Layer.Layer<Socket.Socket> =>
  Layer.effect(Socket.Socket, Socket.makeWebSocket(url)).pipe(Layer.provide(Socket.layerWebSocketConstructorGlobal))

export class StormApi extends Context.Service<
  StormApi,
  { readonly call: RpcClient.RpcClient.Flat<Actions, RpcClientError.RpcClientError> }
>()("storm/client/StormApi") {
  static readonly layerHttp = (url: string) => over(RpcClient.layerProtocolHttp({ url }))

  static readonly layerSocket = (url: string) =>
    over(RpcClient.layerProtocolSocket({ retryTransientErrors: true }).pipe(Layer.provide(socketTo(url))))
}

const over = <E, R>(protocol: Layer.Layer<RpcClient.Protocol, E, R>) =>
  Layer.effect(
    StormApi,
    RpcClient.make(actions, { flatten: true }).pipe(Effect.map((call) => StormApi.of({ call })))
  ).pipe(Layer.provide(protocol), Layer.provide(RpcSerialization.layerNdjson), Layer.provide(FetchHttpClient.layer))
