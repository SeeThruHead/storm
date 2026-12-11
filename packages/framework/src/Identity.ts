import { Actor } from "@storm/kernel/Actor.ts"
import { Array as Arr, Context, Effect, Layer, Option, Redacted, Schema } from "effect"
import { Cookies, Headers, HttpServerRequest, HttpServerResponse } from "effect/http"
import { RpcMiddleware } from "effect/rpc"

export const tokenCookie = "storm_token"

const bearerPrefix = "Bearer "

export class CurrentActor extends Context.Service<CurrentActor, Actor>()("@storm/framework/CurrentActor") {}

export class Principals extends Context.Service<
  Principals,
  {
    readonly identify: (token: Redacted.Redacted) => Effect.Effect<Option.Option<Actor>>
    readonly tokenless: Effect.Effect<Option.Option<Actor>>
  }
>()("@storm/framework/Principals") {}

export class Unidentified extends Schema.TaggedError<Unidentified, { readonly brand: unique symbol }>()(
  "Unidentified",
  {
    message: Schema.NonEmptyString
  }
) {}

export class Identified extends RpcMiddleware.Service<Identified, { provides: CurrentActor }>()(
  "@storm/framework/Identified",
  { error: Unidentified }
) {}

const bearer = (headers: Headers.Headers): Option.Option<string> =>
  Option.flatMap(Headers.get(headers, "authorization"), (value) =>
    value.startsWith(bearerPrefix) ? Option.some(value.slice(bearerPrefix.length)) : Option.none()
  )

const cookie = (headers: Headers.Headers): Option.Option<string> =>
  Option.flatMap(Headers.get(headers, "cookie"), (value) =>
    Option.fromNullishOr(Cookies.parseHeader(value)[tokenCookie])
  )

export const tokenOf = (headers: Headers.Headers): Option.Option<Redacted.Redacted> =>
  Option.map(
    Option.orElse(bearer(headers), () => cookie(headers)),
    Redacted.make
  )

const unknownToken = new Unidentified({ message: "That token belongs to no one Storm knows." })

const noToken = new Unidentified({ message: "Storm doesn't know who is calling. Log in first." })

export const callerOf = Effect.fnUntraced(function* (headers: Headers.Headers) {
  const principals = yield* Principals
  const token = tokenOf(headers)
  const known = yield* Option.match(token, { onNone: () => principals.tokenless, onSome: principals.identify })

  if (Option.isNone(token)) return yield* Effect.fromOption(known).pipe(Effect.mapError(() => noToken))

  return yield* Effect.fromOption(known).pipe(Effect.mapError(() => unknownToken))
})

export const identifiedLayer = Layer.effect(
  Identified,
  Effect.map(
    Effect.context<Principals>(),
    (context) =>
      (handled, { headers }) =>
        Effect.flatMap(callerOf(headers).pipe(Effect.provideContext(context)), (actor) =>
          Effect.provideService(handled, CurrentActor, actor)
        )
  )
)

export type Holder = { readonly token: Redacted.Redacted; readonly actor: Actor }

export const sameSecret = (left: string, right: string): boolean =>
  Array.from(left).reduce(
    (difference, character, index) => difference | (character.charCodeAt(0) ^ right.charCodeAt(index)),
    left.length ^ right.length
  ) === 0

export const principalsOf = (holders: ReadonlyArray<Holder>): Principals["Service"] => ({
  identify: (token) =>
    Effect.succeed(
      Option.map(
        Arr.last(holders.filter((holder) => sameSecret(Redacted.value(holder.token), Redacted.value(token)))),
        (holder) => holder.actor
      )
    ),
  tokenless: Effect.succeedNone
})

export const knownBy = (holders: ReadonlyArray<Holder>) => Layer.succeed(Principals, principalsOf(holders))

const strangerRefused = HttpServerResponse.text("Storm doesn't know who is calling. Log in first.", {
  status: 401,
  headers: { "cache-control": "no-store" }
})

export const forCallers =
  (principals: Principals["Service"]) =>
  <E, R>(handler: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>) =>
    Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) =>
      callerOf(request.headers).pipe(
        Effect.provideService(Principals, principals),
        Effect.matchEffect({ onFailure: () => Effect.succeed(strangerRefused), onSuccess: () => handler })
      )
    )
