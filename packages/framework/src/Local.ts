import { BunSocket, BunSocketServer } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { Rpc, RpcClient, RpcGroup, RpcSerialization, RpcServer } from "effect/rpc"

export const layer = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>, socket: string) =>
  RpcServer.layer(actions).pipe(
    Layer.provide(RpcServer.layerProtocolSocketServer),
    Layer.provide(BunSocketServer.layer({ path: socket })),
    Layer.provide(RpcSerialization.layerNdjson)
  )

const openWithin = "1 second"

const protocol = (socket: string) =>
  RpcClient.layerProtocolSocket({ retryTransientErrors: true }).pipe(
    Layer.provide(BunSocket.layerNet({ path: socket })),
    Layer.provide(RpcSerialization.layerNdjson)
  )

export const client = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>, socket: string) =>
  Effect.flatMap(Layer.build(protocol(socket)), (built) => Effect.provide(RpcClient.make(actions), built))

export const listening = (socket: string) =>
  Effect.scoped(
    Effect.flatMap(BunSocket.makeNet({ path: socket, openTimeout: openWithin }), (opened) => opened.reader)
  ).pipe(
    Effect.as(true),
    Effect.orElseSucceed(() => false)
  )
