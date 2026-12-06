import { BunHttpServer, BunRuntime, BunServices } from "@effect/platform-bun"
import { Config, Effect, Layer, Option } from "effect"
import { SecureRandom } from "effect/crypto"
import { HttpRouter } from "effect/http"
import * as Api from "./server/Api.ts"
import * as Client from "./server/Client.ts"
import * as Fakes from "./server/Fakes.ts"
import * as Keeper from "./server/Keeper.ts"
import * as Real from "./server/Real.ts"
import * as Performance from "@storm/framework/Performance.ts"
import * as Traces from "./server/Traces.ts"
import * as AgentSdk from "@storm/sessions/agent/AgentSdk.ts"

const here = (relative: string) => new URL(relative, import.meta.url).pathname

const home = Config.String("HOME")

const streamsCloseWithin = "2 seconds"

const settings = Config.all({
  role: Config.Literals(["server", "holder"], "STORM_ROLE").pipe(Config.withDefault("server")),
  port: Config.Port("STORM_PORT").pipe(Config.withDefault(4310)),
  hostname: Config.String("STORM_HOST").pipe(Config.withDefault("127.0.0.1")),
  dist: Config.String("STORM_CLIENT_DIR").pipe(Config.withDefault(here("../dist"))),
  backend: Config.Literals(["fake", "real"], "STORM_BACKEND").pipe(Config.withDefault("fake")),
  real: Config.all({
    data: Config.String("STORM_DATA_DIR").pipe(
      Config.orElse(() => Config.map(home, (dir) => `${dir}/.local/share/storm`))
    ),
    graph: Config.String("STORM_GRAPH").pipe(Config.withDefault(here("../graph.json"))),
    home,
    shell: Config.String("SHELL").pipe(Config.withDefault("/bin/bash")),
    path: Config.String("PATH"),
    machine: Config.String("STORM_MACHINE").pipe(Config.withDefault("sthdev")),
    terminals: Config.Literals(["in-process", "held"], "STORM_TERMINALS").pipe(Config.withDefault("in-process"))
  })
})

const agents = Effect.flatMap(Config.option(Config.NonEmptyString("STORM_CLAUDE_AUTH")), (auth) =>
  Option.isSome(auth) ? Effect.asSome(AgentSdk.settings) : Effect.succeedNone
)

const holder = (real: Keeper.Settings) =>
  Effect.scoped(Keeper.holder(real)).pipe(Effect.provide(Layer.merge(BunServices.layer, SecureRandom.layerWebCrypto)))

const web = Effect.gen(function* () {
  const { port, hostname, dist, backend, real } = yield* settings
  const claude = yield* agents
  const backing = backend === "real" ? Real.layer({ ...real, agents: claude }) : Fakes.withKeeper(real)

  return HttpRouter.serve(Layer.mergeAll(Api.routes, Traces.routes, Client.routes(dist))).pipe(
    Layer.provide(backing),
    Layer.provide(BunHttpServer.layer({ port, hostname, gracefulShutdownTimeout: streamsCloseWithin })),
    Layer.provide(Performance.layer),
    Layer.provide(Traces.layer)
  )
})

const launched = Effect.gen(function* () {
  const { role, real } = yield* settings
  if (role === "holder") return yield* holder(real)

  return yield* Layer.launch(Layer.unwrap(web))
})

BunRuntime.runMain(launched)
