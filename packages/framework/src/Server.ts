import { Effect, Layer, Option, Redacted } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"
import { Rpc, RpcClient, RpcGroup, RpcSerialization, RpcServer } from "effect/rpc"
import { Identified, identifiedLayer } from "./Identity.ts"
import { Timed, timedLayer } from "./Performance.ts"
import { websocketProtocol } from "./SocketLog.ts"

import { path, socketPath } from "./RpcPaths.ts"

export { path, socketPath }

export const guarded = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>) =>
  actions.middleware(Timed).middleware(Identified)

export const layer = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>) =>
  Layer.mergeAll(
    RpcServer.layerHttp({ group: guarded(actions), path, protocol: "http" }),
    RpcServer.layer(guarded(actions)).pipe(Layer.provide(websocketProtocol(socketPath)))
  ).pipe(Layer.provide([RpcSerialization.layerNdjson, timedLayer, identifiedLayer]))

const signedWith =
  (token: Option.Option<Redacted.Redacted>) =>
  <E, R>(http: HttpClient.HttpClient.With<E, R>): HttpClient.HttpClient.With<E, R> =>
    Option.match(token, {
      onNone: () => http,
      onSome: (held) => HttpClient.mapRequest(http, HttpClientRequest.bearerToken(Redacted.value(held)))
    })

export const client = <Rpcs extends Rpc.Any>(
  actions: RpcGroup.RpcGroup<Rpcs>,
  url: string,
  token: Option.Option<Redacted.Redacted> = Option.none()
) =>
  RpcClient.make(guarded(actions)).pipe(
    Effect.provide(
      RpcClient.layerProtocolHttp({ url, transformClient: signedWith(token) }).pipe(
        Layer.provide(RpcSerialization.layerNdjson)
      )
    )
  )
