import { BunHttpServer, BunRuntime, BunServices } from "@effect/platform-bun"
import { Config, Effect, Layer, Option, References, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { HttpRouter } from "effect/http"
import { Command, Flag } from "effect/cli"
import * as Vault from "@storm/identity/Vault.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import * as Login from "./server/Login.ts"

import * as Web from "./server/Web.ts"
import * as PortFile from "./server/PortFile.ts"
import * as Fakes from "./server/Fakes.ts"
import * as SeededTimeline from "./server/SeededTimeline.ts"
import * as Keeper from "./server/Keeper.ts"
import * as Real from "./server/Real.ts"
import * as Performance from "@storm/framework/Performance.ts"
import * as Traces from "./server/Traces.ts"
import * as AgentSdk from "@storm/sessions/agent/AgentSdk.ts"

const here = (relative: string) => new URL(relative, import.meta.url).pathname

const home = Config.String("HOME")

const streamsCloseWithin = "2 seconds"

const ListenPort = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 65535 }))

const settings = Config.all({
  role: Config.Literals(["server", "holder"], "STORM_ROLE").pipe(Config.withDefault("server")),
  logLevel: Config.Literals(["Error", "Warn", "Info", "Debug"], "STORM_LOG_LEVEL").pipe(Config.withDefault("Info")),
  port: Config.schema(ListenPort, "STORM_PORT").pipe(Config.withDefault(4310)),
  hostname: Config.String("STORM_HOST").pipe(Config.withDefault("127.0.0.1")),
  dist: Config.String("STORM_CLIENT_DIR").pipe(Config.withDefault(here("../dist"))),
  backend: Config.Literals(["fake", "real"], "STORM_BACKEND").pipe(Config.withDefault("fake")),
  seeds: Config.schema(SeededTimeline.SeedCount, "STORM_SEED_FACTS").pipe(Config.withDefault(SeededTimeline.noSeeds)),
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
  const { port, hostname, dist, backend, real, seeds } = yield* settings
  const seeded = yield* SeededTimeline.seedsFor(backend, seeds)
  const claude = yield* agents
  const backing = backend === "real" ? Real.layer({ ...real, agents: claude }) : Fakes.withKeeper(real, seeded)

  return Layer.merge(HttpRouter.serve(Web.routes(dist)), PortFile.layer(real.data)).pipe(
    Layer.provide(backing),
    Layer.provide(BunHttpServer.layer({ port, hostname, gracefulShutdownTimeout: streamsCloseWithin })),
    Layer.provide(Performance.layer),
    Layer.provide(Traces.layer)
  )
})

const roleRun = Effect.gen(function* () {
  const { role, real } = yield* settings

  if (role === "holder") return yield* holder(real)

  return yield* Layer.launch(Layer.unwrap(web))
})

const launched = Effect.flatMap(settings, ({ logLevel }) =>
  roleRun.pipe(Effect.provideService(References.MinimumLogLevel, logLevel))
)

const login = Command.make(
  "login",
  {
    rotate: Flag.Boolean("rotate").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Replace the owner's token first, which logs out every browser holding the old one.")
    ),
    print: Flag.Boolean("print").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Print the one-time link instead of opening it, for another device.")
    ),
    owner: Flag.String("owner").pipe(Flag.withDescription("The owner's node name."), Flag.withDefault("shane")),
    url: Flag.String("url").pipe(
      Flag.withDescription("Where Storm answers, as the browser reaches it."),
      Flag.withDefault("http://localhost:4310")
    )
  },
  (flags) =>
    Effect.flatMap(settings, ({ real }) =>
      Login.run({ ...flags, owner: NodeName.make(flags.owner) }).pipe(
        Effect.provide(Vault.files(`${real.data}/secrets`)),
        Effect.scoped
      )
    )
).pipe(Command.withDescription("Log a browser in as Storm's owner with a one-time link."))

const storm = Command.make("storm", {}, () => launched).pipe(Command.withSubcommands([login]))

BunRuntime.runMain(Command.run(storm, { version: "0.0.0" }).pipe(Effect.provide(BunServices.layer)))
