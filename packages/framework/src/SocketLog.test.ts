import { assert, layer } from "@effect/vitest"
import { Context, Effect, Layer, Logger, Queue, References, Schema } from "effect"
import { HttpServer } from "effect/http"
import * as Action from "./Action.ts"
import { tokenCookie } from "./Identity.ts"
import { serve } from "./Server.testing.ts"
import * as Server from "./Server.ts"

const Ping = Action.query("Ping", {
  description: "Answer pong.",
  payload: Schema.Void,
  success: Schema.Literal("pong"),
  error: Schema.Never
})

const Pings = Action.group(Ping)

const handlers = Pings.toLayer(Effect.succeed(Pings.of({ Ping: () => Effect.succeed("pong" as const) })))

class Heard extends Context.Service<Heard, Queue.Queue<string>>()("test/Heard") {}

const heardLayer = Layer.effect(Heard, Queue.unbounded<string>())

const debugLogs = Layer.unwrap(
  Effect.map(Effect.service(Heard), (heard) =>
    Layer.merge(
      Layer.succeed(References.MinimumLogLevel, "Debug"),
      Logger.layer([Logger.make((log) => Queue.offerUnsafe(heard, JSON.stringify(log.message)))])
    )
  )
)

const opened = (url: string, token: string) =>
  Effect.acquireRelease(
    Effect.callback<WebSocket>((resume) => {
      const socket: WebSocket = Reflect.construct(WebSocket, [url, { headers: { cookie: `${tokenCookie}=${token}` } }])
      socket.addEventListener("open", () => resume(Effect.succeed(socket)), { once: true })
    }),
    (socket) => Effect.sync(() => socket.close())
  )

const heardWith = (heard: Queue.Queue<string>, text: string): Effect.Effect<string> =>
  Queue.take(heard).pipe(
    Effect.filterOrElse(
      (line) => line.includes(text),
      () => heardWith(heard, text)
    )
  )

layer(serve(Pings, handlers).pipe(Layer.provide(debugLogs), Layer.provideMerge(heardLayer)))(
  "the server's own record of each socket",
  (served) => {
    served.effect("a socket's opening and its close code and reason are logged with who held it", () =>
      Effect.gen(function* () {
        const heard = yield* Heard

        const url = yield* HttpServer.addressFormattedWith((address) =>
          Effect.succeed(`${address.replace("http", "ws")}${Server.socketPath}`)
        )

        const socket = yield* opened(url, "tester-token")
        socket.close(4000, "the page went away")

        const open = yield* heardWith(heard, "socket opened")
        const closed = yield* heardWith(heard, "socket closed")

        assert.include(open, '"caller":"tester"')
        assert.include(closed, '"code":4000')
        assert.include(closed, '"reason":"the page went away"')
        assert.include(closed, '"caller":"tester"')
      }).pipe(Effect.scoped)
    )
  }
)
