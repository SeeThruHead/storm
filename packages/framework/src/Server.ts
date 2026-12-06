import { Effect, Layer } from "effect"
import { Rpc, RpcClient, RpcGroup, RpcSerialization, RpcServer } from "effect/rpc"

export const path = "/rpc"

export const layer = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>) =>
  RpcServer.layerHttp({ group: actions, path, protocol: "http" }).pipe(Layer.provide(RpcSerialization.layerNdjson))

export const client = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>, url: string) =>
  RpcClient.make(actions).pipe(
    Effect.provide(RpcClient.layerProtocolHttp({ url }).pipe(Layer.provide(RpcSerialization.layerNdjson)))
  )
