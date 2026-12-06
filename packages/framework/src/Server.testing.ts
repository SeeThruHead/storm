import { BunHttpServer } from "@effect/platform-bun"
import { Effect, Layer, Option, Redacted } from "effect"
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http"
import type { Rpc, RpcGroup } from "effect/rpc"
import { SystemActor } from "@storm/kernel/Actor.ts"
import { knownBy } from "./Identity.ts"
import type { Principals } from "./Identity.ts"
import * as Server from "./Server.ts"

export const tester = SystemActor.make({ name: "tester" })

export const testerToken = Redacted.make("tester-token")

export const serve = <Rpcs extends Rpc.Any, E, R, PE = never, PR = never>(
  actions: RpcGroup.RpcGroup<Rpcs>,
  handlers: Layer.Layer<Rpc.ToHandler<Rpcs>, E, R>,
  principals: Layer.Layer<Principals, PE, PR> = knownBy([{ token: testerToken, actor: tester }])
) =>
  HttpRouter.serve(Server.layer(actions).pipe(Layer.provide([handlers, principals])), {
    disableLogger: true,
    disableListenLog: true
  }).pipe(Layer.provideMerge(BunHttpServer.layerTest))

export const client = <Rpcs extends Rpc.Any>(
  actions: RpcGroup.RpcGroup<Rpcs>,
  token: Option.Option<Redacted.Redacted> = Option.some(testerToken)
) =>
  HttpServer.addressFormattedWith((address) =>
    Server.client(actions, `${address}${Server.path}`, token).pipe(Effect.provide(FetchHttpClient.layer))
  )
