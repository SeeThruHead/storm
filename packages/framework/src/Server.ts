import { Effect, Layer } from "effect"
import { Rpc, RpcClient, RpcGroup, RpcSerialization, RpcServer } from "effect/rpc"
import { Identified, identifiedLayer } from "./Identity.ts"
import { Timed, timedLayer } from "./Performance.ts"

import { path, socketPath } from "./RpcPaths.ts"

export { path, socketPath }

export const guarded = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>) =>
  actions.middleware(Timed).middleware(Identified)

export const layer = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>) =>
  Layer.mergeAll(
    RpcServer.layerHttp({ group: guarded(actions), path, protocol: "http" }),
    RpcServer.layerHttp({ group: guarded(actions), path: socketPath, protocol: "websocket" })
  ).pipe(Layer.provide([RpcSerialization.layerNdjson, timedLayer, identifiedLayer]))

export const client = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>, url: string) =>
  RpcClient.make(guarded(actions)).pipe(
    Effect.provide(RpcClient.layerProtocolHttp({ url }).pipe(Layer.provide(RpcSerialization.layerNdjson)))
  )
