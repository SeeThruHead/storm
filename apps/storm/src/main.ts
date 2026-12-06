import { BunHttpServer, BunRuntime } from "@effect/platform-bun"
import { Config, Effect, Layer } from "effect"
import { HttpRouter } from "effect/http"
import * as Api from "./server/Api.ts"
import * as Client from "./server/Client.ts"
import * as Fakes from "./server/Fakes.ts"

const settings = Config.all({
  port: Config.Port("STORM_PORT").pipe(Config.withDefault(4310)),
  hostname: Config.String("STORM_HOST").pipe(Config.withDefault("127.0.0.1")),
  dist: Config.String("STORM_CLIENT_DIR").pipe(Config.withDefault(new URL("../dist", import.meta.url).pathname))
})

const server = Layer.unwrap(
  Effect.map(settings, ({ port, hostname, dist }) =>
    HttpRouter.serve(Layer.mergeAll(Api.routes, Client.routes(dist))).pipe(
      Layer.provide(Fakes.layer),
      Layer.provide(BunHttpServer.layer({ port, hostname }))
    )
  )
)

BunRuntime.runMain(Layer.launch(server))
