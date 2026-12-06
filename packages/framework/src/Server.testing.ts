import { BunHttpServer } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http"
import type { Rpc, RpcGroup } from "effect/rpc"
import { SystemActor } from "@storm/kernel/Actor.ts"
import { knownBy } from "./Identity.ts"
import type { Principals } from "./Identity.ts"
import * as Server from "./Server.ts"

const tester = SystemActor.make({ name: "tester" })

export const serve = <Rpcs extends Rpc.Any, E, R, PE = never, PR = never>(
  actions: RpcGroup.RpcGroup<Rpcs>,
  handlers: Layer.Layer<Rpc.ToHandler<Rpcs>, E, R>,
  principals: Layer.Layer<Principals, PE, PR> = knownBy(tester, [])
) =>
  HttpRouter.serve(Server.layer(actions).pipe(Layer.provide([handlers, principals])), {
    disableLogger: true,
    disableListenLog: true
  }).pipe(Layer.provideMerge(BunHttpServer.layerTest))

export const client = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>) =>
  HttpServer.addressFormattedWith((address) =>
    Server.client(actions, `${address}${Server.path}`).pipe(Effect.provide(FetchHttpClient.layer))
  )
