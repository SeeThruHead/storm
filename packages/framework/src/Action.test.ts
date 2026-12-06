import { assert, describe, it, layer } from "@effect/vitest"
import { Effect, Schema, Stream } from "effect"
import * as Action from "./Action.ts"
import { client, serve } from "./Server.testing.ts"

class Missing extends Schema.TaggedError<Missing, { readonly brand: unique symbol }>()("Missing", {
  who: Schema.String
}) {}

const Greet = Action.query("Greet", {
  description: "Say hello to someone by name.",
  payload: Schema.Struct({ who: Schema.String }),
  success: Schema.String,
  error: Missing
})

const Rename = Action.command("Rename", {
  description: "Change the stored name.",
  payload: Schema.Struct({ who: Schema.String }),
  success: Schema.Void,
  error: Schema.Never
})

const Count = Action.stream("Count", {
  description: "Count up to a number.",
  payload: Schema.Struct({ to: Schema.Int }),
  success: Schema.Int,
  error: Schema.Never
})

const Greeter = Action.group(Greet, Rename, Count)

const handlers = Greeter.toLayer({
  Greet: ({ who }) => (who === "" ? Effect.fail(new Missing({ who })) : Effect.succeed(`hello ${who}`)),
  Rename: () => Effect.void,
  Count: ({ to }) => Stream.range(1, to)
})

describe("Action.catalogue", () => {
  it("describes every action with its kind and description, ready for a CLI or MCP surface", () => {
    assert.deepStrictEqual(Action.catalogue(Greeter), [
      { tag: "Greet", kind: "query", description: "Say hello to someone by name." },
      { tag: "Rename", kind: "command", description: "Change the stored name." },
      { tag: "Count", kind: "stream", description: "Count up to a number." }
    ])
  })
})

layer(serve(Greeter, handlers))("an action group served over HTTP", (served) => {
  served.effect("answers a query, runs a command and streams, through the NDJSON wire format", () =>
    Effect.gen(function* () {
      const greeter = yield* client(Greeter)
      const greeting = yield* greeter.Greet({ who: "Shane" })
      const renamed = yield* greeter.Rename({ who: "Storm" })
      const counted = yield* Stream.runCollect(greeter.Count({ to: 3 }))

      assert.strictEqual(greeting, "hello Shane")
      assert.isUndefined(renamed)
      assert.deepStrictEqual(Array.from(counted), [1, 2, 3])
    })
  )

  served.effect("carries a typed error across the wire", () =>
    Effect.gen(function* () {
      const greeter = yield* client(Greeter)
      const error = yield* Effect.flip(greeter.Greet({ who: "" }))

      assert.strictEqual(error._tag, "Missing")
    })
  )
})
