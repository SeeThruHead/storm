import { assert, describe, it } from "@effect/vitest"
import { tokenCookie } from "@storm/framework/Identity.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Option, Redacted } from "effect"
import { SecureRandom } from "effect/crypto"
import { HttpRouter } from "effect/http"
import * as LoginPage from "./LoginPage.ts"
import { Logins, layer, tokenName } from "./Logins.ts"
import { Vault } from "./Vault.ts"
import * as VaultMemory from "./VaultMemory.ts"

const shane = NodeName.make("shane")

const logins = layer({ owner: Option.some({ name: shane, actor: owner }), agents: [] }).pipe(
  Layer.provideMerge(VaultMemory.memory),
  Layer.provide(SecureRandom.layerWebCrypto)
)

const visit = Effect.fn(function* (held: Logins["Service"], query: string) {
  const web = HttpRouter.toWebHandler(LoginPage.routes.pipe(Layer.provide(Layer.succeed(Logins, held))), {
    disableLogger: true
  })

  const answer = yield* Effect.promise(() => web.handler(new Request(`http://storm.test${LoginPage.path}${query}`)))
  const body = yield* Effect.promise(() => answer.text())
  yield* Effect.promise(() => web.dispose())

  return { status: answer.status, headers: answer.headers, body }
})

describe("the login page", () => {
  it.live("a fresh code sets the owner's token as a strict, script-proof cookie and sends the browser home", () =>
    Effect.gen(function* () {
      const held = yield* Logins
      const vault = yield* Vault
      const code = yield* held.mintCode(owner)
      const token = yield* vault.read(shane, tokenName)

      const answer = yield* visit(held, `?code=${code}`)
      const cookie = answer.headers.get("set-cookie") ?? ""

      assert.strictEqual(answer.status, 303)
      assert.strictEqual(answer.headers.get("location"), "/")
      assert.include(cookie, `${tokenCookie}=${Redacted.value(token)}`)
      assert.include(cookie, "HttpOnly")
      assert.include(cookie, "SameSite=Strict")
      assert.strictEqual(answer.headers.get("cache-control"), "no-store")
      assert.strictEqual(answer.headers.get("referrer-policy"), "no-referrer")
    }).pipe(Effect.provide(logins))
  )

  it.live("a used, wrong or missing code gets the same plain refusal, with no cookie and no detail", () =>
    Effect.gen(function* () {
      const held = yield* Logins
      const code = yield* held.mintCode(owner)
      yield* visit(held, `?code=${code}`)

      const answers = yield* Effect.forEach([`?code=${code}`, "?code=0000", ""], (query) => visit(held, query))

      assert.isTrue(answers.every((answer) => answer.status === 403))
      assert.isTrue(answers.every((answer) => answer.headers.get("set-cookie") === null))
      assert.deepStrictEqual(
        answers.map((answer) => answer.body),
        answers.map(() => "That login link doesn't work. Run the login command again for a new one.")
      )
    }).pipe(Effect.provide(logins))
  )
})
