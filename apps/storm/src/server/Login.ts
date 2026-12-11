import * as Server from "@storm/framework/Server.ts"
import { IdentityActions } from "@storm/identity/Actions.ts"
import { tokenName } from "@storm/identity/Logins.ts"
import * as LoginPage from "@storm/identity/LoginPage.ts"
import { Vault } from "@storm/identity/Vault.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { Console, Effect, Option, Schema } from "effect"
import { FetchHttpClient } from "effect/http"
import { ChildProcess } from "effect/process"

export type Options = {
  readonly owner: NodeName
  readonly url: string
  readonly rotate: boolean
  readonly print: boolean
}

export class LoginFailed extends Schema.TaggedError<LoginFailed, { readonly brand: unique symbol }>()("LoginFailed", {
  message: Schema.NonEmptyString
}) {}

const noToken = new LoginFailed({
  message: "Storm has no owner token yet. Start the Storm server once, then run login again."
})

const opened = (link: string) =>
  Effect.scoped(
    Effect.flatMap(
      ChildProcess.make("sth-seat", ["open", link], { stdout: "inherit", stderr: "inherit" }),
      (seat) => seat.exitCode
    )
  )

const asOwner = Effect.fnUntraced(function* (options: Options) {
  const vault = yield* Vault
  const token = yield* vault.read(options.owner, tokenName).pipe(Effect.mapError(() => noToken))

  return yield* Server.client(IdentityActions, `${options.url}${Server.path}`, Option.some(token)).pipe(
    Effect.provide(FetchHttpClient.layer)
  )
})

export const run = Effect.fn("Login.run")(function* (options: Options) {
  const before = yield* asOwner(options)

  if (options.rotate) yield* before.RotateOwnerToken()
  const identity = yield* asOwner(options)
  const code = yield* identity.MintLoginCode()
  const link = `${options.url}${LoginPage.path}?code=${code}`

  if (options.print) return yield* Console.log(link)

  yield* opened(link)
})
