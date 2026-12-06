import { BunHttpServer } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http"
import type { Rpc, RpcGroup } from "effect/rpc"
import * as Server from "./Server.ts"

export const serve = <Rpcs extends Rpc.Any, E, R>(
  actions: RpcGroup.RpcGroup<Rpcs>,
  handlers: Layer.Layer<Rpc.ToHandler<Rpcs>, E, R>
) =>
  HttpRouter.serve(Server.layer(actions).pipe(Layer.provide(handlers)), {
    disableLogger: true,
    disableListenLog: true
  }).pipe(Layer.provideMerge(BunHttpServer.layerTest))

export const client = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>) =>
  HttpServer.addressFormattedWith((address) =>
    Server.client(actions, `${address}${Server.path}`).pipe(Effect.provide(FetchHttpClient.layer))
  )
