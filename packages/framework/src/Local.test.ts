import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { Effect, Fiber, FileSystem, Layer, Schema, Stream } from "effect"
import * as Action from "./Action.ts"
import * as Local from "./Local.ts"

class Missing extends Schema.TaggedError<Missing, { readonly brand: unique symbol }>()("Missing", {
  who: Schema.String
}) {}

const Greet = Action.query("Greet", {
  description: "Say hello to someone by name.",
  payload: Schema.Struct({ who: Schema.String }),
  success: Schema.String,
  error: Missing
})

const Count = Action.stream("Count", {
  description: "Count up to a number.",
  payload: Schema.Struct({ to: Schema.Int }),
  success: Schema.Int,
  error: Schema.Never
})

const Greeter = Action.group(Greet, Count)

const handlers = Greeter.toLayer({
  Greet: ({ who }) => (who === "" ? Effect.fail(new Missing({ who })) : Effect.succeed(`hello ${who}`)),
  Count: ({ to }) => Stream.range(1, to)
})

const socketIn = Effect.map(
  Effect.flatMap(FileSystem.FileSystem, (fs) => fs.makeTempDirectoryScoped()),
  (directory) => `${directory}/greeter.sock`
)

const served = (socket: string) => Layer.build(Local.layer(Greeter, socket).pipe(Layer.provide(handlers)))

describe("Local", () => {
  it.live("carries calls, typed failures and streams over a unix socket on this machine", () =>
    Effect.gen(function* () {
      const socket = yield* socketIn
      yield* served(socket)
      const greeter = yield* Local.client(Greeter, socket)

      const hello = yield* greeter.Greet({ who: "Shane" })
      const missing = yield* Effect.flip(greeter.Greet({ who: "" }))
      const counted = yield* Stream.runCollect(greeter.Count({ to: 3 }))

      assert.strictEqual(hello, "hello Shane")
      assert.strictEqual(missing._tag, "Missing")
      assert.deepStrictEqual(counted, [1, 2, 3])
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )

  it.live("a client made before anything listens connects once the socket is served", () =>
    Effect.gen(function* () {
      const socket = yield* socketIn
      const greeter = yield* Local.client(Greeter, socket)
      const answer = yield* Effect.forkScoped(greeter.Greet({ who: "early" }))
      yield* Effect.sleep("200 millis")
      yield* served(socket)

      const greeting = yield* Fiber.join(answer)

      assert.strictEqual(greeting, "hello early")
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer), Effect.timeout("10 seconds"))
  )

  it.live("listening tells a served socket from one nothing answers on", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const socket = yield* socketIn
      const dead = `${socket}.dead`
      yield* served(socket)
      yield* fs.writeFileString(dead, "")

      const live = yield* Local.listening(socket)
      const gone = yield* Local.listening(dead)

      assert.isTrue(live)
      assert.isFalse(gone)
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )
})
