import { assert, layer } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Actor, NodeActor } from "@storm/kernel/Actor.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { Effect, Redacted, Schema } from "effect"
import * as Action from "./Action.ts"
import { CurrentActor, Identified, Unidentified, knownBy, tokenCookie } from "./Identity.ts"
import { client, serve } from "./Server.testing.ts"

const Whoami = Action.query("Whoami", {
  description: "Say who is calling.",
  payload: Schema.Void,
  success: Actor,
  error: Schema.Never
})

const Caller = Action.group(Whoami).middleware(Identified)

const handlers = Caller.toLayer(Effect.succeed(Caller.of({ Whoami: () => Effect.service(CurrentActor) })))

const lead = NodeActor.make({ node: NodeName.make("storm-lead") })

const principals = knownBy(owner, [{ token: Redacted.make("lead-token"), actor: lead }])

layer(serve(Caller, handlers, principals))("who is calling", (served) => {
  served.effect("a call with no token is the anonymous caller", () =>
    Effect.gen(function* () {
      const api = yield* client(Caller)

      const caller = yield* api.Whoami()

      assert.deepStrictEqual(caller, owner)
    })
  )

  served.effect("a bearer token or the token cookie is the agent it was minted for", () =>
    Effect.gen(function* () {
      const api = yield* client(Caller)
      const byHeader = yield* api.Whoami(undefined, { headers: { authorization: "Bearer lead-token" } })
      const byCookie = yield* api.Whoami(undefined, { headers: { cookie: `theme=dark; ${tokenCookie}=lead-token` } })

      assert.deepStrictEqual(byHeader, lead)
      assert.deepStrictEqual(byCookie, lead)
    })
  )

  served.effect("a token no one holds, even one a character off, is refused, never taken as the anonymous caller", () =>
    Effect.gen(function* () {
      const api = yield* client(Caller)
      const refused = yield* Effect.forEach(["stolen", "lead-toke", "lead-tokenx", "lead-tokem"], (token) =>
        api.Whoami(undefined, { headers: { authorization: `Bearer ${token}` } }).pipe(Effect.flip)
      )

      assert.isTrue(refused.every(Schema.is(Unidentified)))
    })
  )
})
