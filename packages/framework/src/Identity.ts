import { Actor } from "@storm/kernel/Actor.ts"
import { Array as Arr, Context, Effect, Layer, Option, Redacted, Schema } from "effect"
import { Cookies, Headers } from "effect/http"
import { RpcMiddleware } from "effect/rpc"

export const tokenCookie = "storm_token"

const bearerPrefix = "Bearer "

export class CurrentActor extends Context.Service<CurrentActor, Actor>()("@storm/framework/CurrentActor") {}

export class Principals extends Context.Service<
  Principals,
  {
    readonly identify: (token: Redacted.Redacted) => Effect.Effect<Option.Option<Actor>>
    readonly anonymous: Actor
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

export const callerOf = Effect.fnUntraced(function* (headers: Headers.Headers) {
  const principals = yield* Principals
  const token = tokenOf(headers)
  if (Option.isNone(token)) return principals.anonymous
  const known = yield* principals.identify(token.value)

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

const sameToken = (left: string, right: string): boolean =>
  Array.from(left).reduce(
    (difference, character, index) => difference | (character.charCodeAt(0) ^ right.charCodeAt(index)),
    left.length ^ right.length
  ) === 0

export const principalsOf = (anonymous: Actor, holders: ReadonlyArray<Holder>): Principals["Service"] => ({
  identify: (token) =>
    Effect.succeed(
      Option.map(
        Arr.last(holders.filter((holder) => sameToken(Redacted.value(holder.token), Redacted.value(token)))),
        (holder) => holder.actor
      )
    ),
  anonymous
})

export const knownBy = (anonymous: Actor, holders: ReadonlyArray<Holder>) =>
  Layer.succeed(Principals, principalsOf(anonymous, holders))
