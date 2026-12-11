import { assert, layer } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Actor, NodeActor } from "@storm/kernel/Actor.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { Effect, Option, Redacted, Schema } from "effect"
import * as Action from "./Action.ts"
import { CurrentActor, Identified, Unidentified, knownBy, tokenCookie } from "./Identity.ts"
import { client, serve } from "./Server.testing.ts"

const Whoami = Action.query("Whoami", {
  description: "Say who is calling.",
  payload: Schema.Void,
  success: Actor,
  error: Schema.Never
})

const Ping = Action.query("Ping", {
  description: "Answer pong.",
  payload: Schema.Void,
  success: Schema.Literal("pong"),
  error: Schema.Never
})

const Caller = Action.group(Whoami).middleware(Identified).merge(Action.group(Ping))

const handlers = Caller.toLayer(
  Effect.succeed(Caller.of({ Whoami: () => Effect.service(CurrentActor), Ping: () => Effect.succeed("pong" as const) }))
)

const lead = NodeActor.make({ node: NodeName.make("storm-lead") })

const principals = knownBy([
  { token: Redacted.make("owner-token"), actor: owner },
  { token: Redacted.make("lead-token"), actor: lead }
])

layer(serve(Caller, handlers, principals))("who is calling", (served) => {
  served.effect("a call with no token is refused, never taken as the owner", () =>
    Effect.gen(function* () {
      const api = yield* client(Caller, Option.none())

      const refused = yield* Effect.flip(api.Whoami())

      assert.isTrue(Schema.is(Unidentified)(refused))
    })
  )

  served.effect("an action whose group never asked for an identity still refuses a call with no token", () =>
    Effect.gen(function* () {
      const api = yield* client(Caller, Option.none())
      const known = yield* client(Caller, Option.some(Redacted.make("owner-token")))

      const refused = yield* Effect.flip(api.Ping())
      const answered = yield* known.Ping()

      assert.isTrue(Schema.is(Unidentified)(refused))
      assert.strictEqual(answered, "pong")
    })
  )

  served.effect("a bearer token or the token cookie is the agent it was minted for", () =>
    Effect.gen(function* () {
      const api = yield* client(Caller, Option.none())
      const byHeader = yield* api.Whoami(undefined, { headers: { authorization: "Bearer lead-token" } })
      const byCookie = yield* api.Whoami(undefined, { headers: { cookie: `theme=dark; ${tokenCookie}=lead-token` } })

      assert.deepStrictEqual(byHeader, lead)
      assert.deepStrictEqual(byCookie, lead)
    })
  )

  served.effect("a token no one holds, even one a character off, is refused, never taken as the anonymous caller", () =>
    Effect.gen(function* () {
      const api = yield* client(Caller, Option.none())

      const refused = yield* Effect.forEach(["stolen", "lead-toke", "lead-tokenx", "lead-tokem"], (token) =>
        api.Whoami(undefined, { headers: { authorization: `Bearer ${token}` } }).pipe(Effect.flip)
      )

      assert.isTrue(refused.every(Schema.is(Unidentified)))
    })
  )

  served.effect("an action whose group never asked for an identity still refuses a token no one holds", () =>
    Effect.gen(function* () {
      const api = yield* client(Caller, Option.none())

      const refused = yield* Effect.flip(api.Ping(undefined, { headers: { authorization: "Bearer stolen" } }))
      const answered = yield* api.Ping(undefined, { headers: { authorization: "Bearer lead-token" } })

      assert.isTrue(Schema.is(Unidentified)(refused))
      assert.strictEqual(answered, "pong")
    })
  )
})
