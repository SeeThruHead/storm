import { assert, describe, it, layer } from "@effect/vitest"
import { Effect, Layer, Schema, Stream } from "effect"
import { Tool } from "effect/ai"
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

const greeterTools = Action.tools(Greeter)

const callTool = (name: string, params: Schema.Json) =>
  Effect.gen(function* () {
    const toolkit = yield* greeterTools
    const results = yield* toolkit.handle(name, params)
    const collected = yield* Stream.runCollect(results)

    return collected.map((one) => ({ isFailure: one.isFailure, encoded: one.encodedResult }))
  }).pipe(Effect.provide(Action.toolHandlers(Greeter).pipe(Layer.provide(handlers))))

describe("Action.tools", () => {
  it("gives an agent one tool per query and command, named for the model, and no streams", () => {
    const described = Object.values(greeterTools.tools).map((tool) => [tool.name, tool.description])

    assert.deepStrictEqual(described, [
      ["greet", "Say hello to someone by name."],
      ["rename", "Change the stored name."]
    ])
  })

  it("describes each tool's input with the action's own payload schema", () => {
    const schema = Object.values(greeterTools.tools).map((tool) => Tool.getJsonSchema(tool))

    assert.deepInclude(schema[0], { type: "object", required: ["who"] })
  })

  it.effect("a tool call runs the same handler the RPC runs", () =>
    Effect.gen(function* () {
      const results = yield* callTool("greet", { who: "Shane" })

      assert.deepStrictEqual(results, [{ isFailure: false, encoded: "hello Shane" }])
    })
  )

  it.effect("a typed error comes back to the agent as a failed result, not a crash", () =>
    Effect.gen(function* () {
      const results = yield* callTool("greet", { who: "" })

      assert.deepStrictEqual(results, [
        { isFailure: true, encoded: { _tag: "ActionRefused", action: "Greet", error: { _tag: "Missing", who: "" } } }
      ])
    })
  )

  it.effect("input that doesn't match the payload goes back to the agent as a failure it can correct", () =>
    Effect.gen(function* () {
      const results = yield* callTool("greet", { who: 7 })

      assert.deepStrictEqual(
        results.map((one) => one.isFailure),
        [true]
      )
      assert.include(JSON.stringify(results[0]?.encoded), "ToolParameterValidationError")
    })
  )
})
