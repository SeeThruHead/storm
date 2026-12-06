import type { Actor } from "@storm/kernel/Actor.ts"
import { Cause, Effect, Exit, Layer, Option } from "effect"
import { HttpRouter, HttpServerRequest } from "effect/http"
import { RpcServer } from "effect/rpc"
import { Socket } from "effect/socket"
import { Principals, callerOf } from "./Identity.ts"

const nameOf = (actor: Actor): string => {
  if (actor._tag === "Node") return actor.node
  if (actor._tag === "Person") return actor.handle
  return actor.name
}

const callerName = (caller: Option.Option<Actor>): string =>
  Option.match(caller, { onNone: () => "unidentified", onSome: nameOf })

const closeOf = (error: Socket.SocketError) =>
  error.reason._tag === "SocketCloseError"
    ? { code: error.reason.code, reason: error.reason.closeReason ?? "" }
    : { code: "none", reason: error.reason._tag }

const watchedReader = (reader: Socket.Reader, caller: string): Socket.Reader => ({
  ...reader,
  pull: Effect.tapError(reader.pull, (error) => Effect.logDebug("socket closed", { caller, ...closeOf(error) }))
})

const watched = (socket: Socket.Socket, caller: string): Socket.Socket =>
  Socket.make({
    reader: Effect.map(socket.reader, (reader) => watchedReader(reader, caller)),
    writer: socket.writer
  })

const withWatchedUpgrade = (
  request: HttpServerRequest.HttpServerRequest,
  caller: string
): HttpServerRequest.HttpServerRequest =>
  new Proxy(request, {
    get: (target, key) =>
      key === "upgrade" ? Effect.map(target.upgrade, (socket) => watched(socket, caller)) : Reflect.get(target, key)
  })

const endedBy = (exit: Exit.Exit<unknown, unknown>, caller: string) =>
  Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)
    ? Effect.logDebug("socket closed by the server", { caller })
    : Effect.void

const callerOfRequest = (request: HttpServerRequest.HttpServerRequest) =>
  Effect.map(Effect.option(callerOf(request.headers)), callerName)

const logged = Effect.fnUntraced(function* <A, E, R>(
  upgrade: Effect.Effect<A, E, R>,
  principals: Principals["Service"]
) {
  const request = yield* HttpServerRequest.HttpServerRequest
  const caller = yield* callerOfRequest(request).pipe(Effect.provideService(Principals, principals))
  yield* Effect.logDebug("socket opened", { caller })

  return yield* upgrade.pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, withWatchedUpgrade(request, caller)),
    Effect.onExit((exit) => endedBy(exit, caller))
  )
})

export const websocketProtocol = (path: HttpRouter.PathInput) =>
  Layer.effect(
    RpcServer.Protocol,
    Effect.gen(function* () {
      const principals = yield* Principals
      const { protocol, httpEffect } = yield* RpcServer.makeProtocolWithHttpEffectWebsocket
      const router = yield* HttpRouter.HttpRouter
      yield* router.add("GET", path, logged(httpEffect, principals))

      return protocol
    })
  )
