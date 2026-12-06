import { Effect, Layer } from "effect"
import { Rpc, RpcClient, RpcGroup, RpcSerialization, RpcServer } from "effect/rpc"
import { Timed, timedLayer } from "./Performance.ts"

import { path, socketPath } from "./RpcPaths.ts"

export { path, socketPath }

export const layer = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>) =>
  Layer.mergeAll(
    RpcServer.layerHttp({ group: actions.middleware(Timed), path, protocol: "http" }),
    RpcServer.layerHttp({ group: actions.middleware(Timed), path: socketPath, protocol: "websocket" })
  ).pipe(Layer.provide(RpcSerialization.layerNdjson), Layer.provide(timedLayer))

export const client = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>, url: string) =>
  RpcClient.make(actions).pipe(
    Effect.provide(RpcClient.layerProtocolHttp({ url }).pipe(Layer.provide(RpcSerialization.layerNdjson)))
  )
