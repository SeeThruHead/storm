import { tokenCookie } from "@storm/framework/Identity.ts"
import { Duration, Effect, Option, Redacted } from "effect"
import { HttpRouter, HttpServerResponse } from "effect/http"
import type { HttpServerRequest } from "effect/http"
import { Logins } from "./Logins.ts"

export const path = "/login"

const cookieLifetime = Duration.days(400)

const uncached = { "cache-control": "no-store", "referrer-policy": "no-referrer" }

const refused = HttpServerResponse.text("That login link doesn't work. Run the login command again for a new one.", {
  status: 403,
  headers: uncached
})

const codeIn = (request: HttpServerRequest.HttpServerRequest): string =>
  new URL(request.url, "http://storm.invalid").searchParams.get("code") ?? ""

const loggedIn = (token: Redacted.Redacted) =>
  HttpServerResponse.redirect("/", { status: 303, headers: uncached }).pipe(
    HttpServerResponse.setCookie(tokenCookie, Redacted.value(token), {
      httpOnly: true,
      sameSite: "strict",
      path: "/",
      maxAge: cookieLifetime
    }),
    Effect.orElseSucceed(() => refused)
  )

const answer = (logins: Logins["Service"]) =>
  Effect.fn("LoginPage.redeem")(function* (request: HttpServerRequest.HttpServerRequest) {
    const token = yield* logins.redeem(codeIn(request))

    return yield* Option.match(token, { onNone: () => Effect.succeed(refused), onSome: loggedIn })
  })

export const routes = HttpRouter.use((router) =>
  Effect.flatMap(Effect.service(Logins), (logins) => router.add("GET", path, answer(logins)))
)
