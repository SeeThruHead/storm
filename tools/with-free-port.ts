import { BunRuntime } from "@effect/platform-bun"
import { Effect, Schema } from "effect"

class NoCommand extends Schema.TaggedError<NoCommand, { readonly brand: unique symbol }>()("NoCommand", {
  usage: Schema.String
}) {}

class NoPort extends Schema.TaggedError<NoPort, { readonly brand: unique symbol }>()("NoPort", {}) {}

const usage = "bun tools/with-free-port.ts <ENV_VAR> <command> [args...]"

const freePort = Effect.acquireUseRelease(
  Effect.sync(() => Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() })),
  (server) => (server.port === undefined ? Effect.fail(new NoPort()) : Effect.succeed(server.port)),
  (server) => Effect.promise(() => server.stop(true))
)

const runWithPort = Effect.fn("WithFreePort.run")(function* (argv: ReadonlyArray<string>) {
  const [variable, ...command] = argv

  if (variable === undefined || command.length === 0) return yield* new NoCommand({ usage })
  const port = yield* freePort

  const child = Bun.spawn([...command], {
    env: { ...Bun.env, [variable]: String(port) },
    stdio: ["inherit", "inherit", "inherit"]
  })

  const code = yield* Effect.promise(() => child.exited)

  return yield* Effect.sync(() => process.exit(code))
})

BunRuntime.runMain(runWithPort(Bun.argv.slice(2)))
