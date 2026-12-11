import { Principals, principalsOf, sameSecret } from "@storm/framework/Identity.ts"
import type { Holder } from "@storm/framework/Identity.ts"
import { Actor, nodeActor } from "@storm/kernel/Actor.ts"
import type { PersonActor } from "@storm/kernel/Actor.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { Array as Arr, Context, DateTime, Duration, Effect, Layer, Option, Redacted, Ref } from "effect"
import { SecureRandom } from "effect/crypto"
import { SecretName, Vault } from "./Vault.ts"
import { LoginCode, LoginRefused } from "./LoginCode.ts"

export const tokenName = SecretName.make("storm-token")

export type Owner = { readonly name: NodeName; readonly actor: PersonActor }

export type Roster = {
  readonly owner: Option.Option<Owner>
  readonly agents: ReadonlyArray<NodeName>
  readonly ownerAlways?: boolean
}

export type Pending = { readonly code: Redacted.Redacted; readonly expires: DateTime.Utc }

export class Logins extends Context.Service<
  Logins,
  {
    readonly principals: Principals["Service"]
    readonly mintCode: (caller: Actor) => Effect.Effect<LoginCode, LoginRefused>
    readonly redeem: (code: string) => Effect.Effect<Option.Option<Redacted.Redacted>>
    readonly rotate: (caller: Actor) => Effect.Effect<void, LoginRefused>
  }
>()("@storm/identity/Logins") {}

const tokenBytes = 32

const codeLifetime = Duration.seconds(60)

const hex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")

const ownerOnly = new LoginRefused({ message: "Only Storm's owner can log a browser in." })

const unsaved = new LoginRefused({ message: "The new token could not be saved, so nothing changed." })

const isOwner = (owner: Owner, caller: Actor): boolean =>
  Actor.isAnyOf(["Person"])(caller) && caller.handle === owner.actor.handle

const ownerOf = (roster: Roster, caller: Actor): Effect.Effect<Owner, LoginRefused> =>
  Effect.fromOption(Option.filter(roster.owner, (owner) => isOwner(owner, caller))).pipe(
    Effect.mapError(() => ownerOnly)
  )

const liveAt =
  (now: DateTime.Utc) =>
  (entry: Pending): boolean =>
    DateTime.isGreaterThan(entry.expires, now)

export const withCode = (
  held: ReadonlyArray<Pending>,
  now: DateTime.Utc,
  code: Redacted.Redacted
): ReadonlyArray<Pending> => [...held.filter(liveAt(now)), { code, expires: DateTime.addDuration(now, codeLifetime) }]

const matching = (pending: ReadonlyArray<Pending>, code: string): ReadonlyArray<boolean> =>
  pending.map((held) => sameSecret(Redacted.value(held.code), code))

export const make = Effect.fn("Logins.make")(function* (roster: Roster) {
  const vault = yield* Vault
  const random = yield* SecureRandom.SecureRandom

  const fresh = Effect.map(random.randomBytes(tokenBytes), (bytes) => Redacted.make(hex(bytes)))

  const minted = Effect.fnUntraced(function* (name: NodeName) {
    const token = yield* fresh
    yield* vault.put(name, tokenName, token)

    return token
  })

  const tokenFor = (name: NodeName) =>
    vault.read(name, tokenName).pipe(Effect.catchTag("VaultUnavailable", () => minted(name)))

  const agents = yield* Effect.forEach(roster.agents, (agent) =>
    Effect.map(tokenFor(agent), (token): Holder => ({ token, actor: nodeActor(agent) }))
  )

  const startingToken = yield* Option.match(roster.owner, {
    onNone: () => Effect.succeedNone,
    onSome: (owner) => Effect.asSome(tokenFor(owner.name))
  })

  const ownerToken = yield* Ref.make(startingToken)
  const pending = yield* Ref.make<ReadonlyArray<Pending>>([])

  const ownerHolder = Effect.map(Ref.get(ownerToken), (token) =>
    Option.zipWith(token, roster.owner, (held, owner): Holder => ({ token: held, actor: owner.actor }))
  )

  const principals = Principals.of({
    identify: (token) =>
      Effect.flatMap(ownerHolder, (owner) => principalsOf([...agents, ...Option.toArray(owner)]).identify(token)),
    tokenless: Effect.succeed(
      roster.ownerAlways === true ? Option.map(roster.owner, (owner) => owner.actor) : Option.none()
    )
  })

  const mintCode = Effect.fn("Logins.mintCode")(function* (caller: Actor) {
    yield* ownerOf(roster, caller)
    const code = yield* fresh
    const now = yield* DateTime.now
    yield* Ref.update(pending, (held) => withCode(held, now, code))

    return LoginCode.make(Redacted.value(code))
  })

  const redeem = Effect.fn("Logins.redeem")(function* (code: string) {
    const now = yield* DateTime.now

    const found = yield* Ref.modify(pending, (held) => {
      const hits = matching(held, code)
      const kept = held.filter((entry, index) => !hits[index] && liveAt(now)(entry))
      const used = held.filter((entry, index) => hits[index] && liveAt(now)(entry))

      return [Arr.isReadonlyArrayNonEmpty(used), kept]
    })

    if (!found) return Option.none()

    return yield* Ref.get(ownerToken)
  })

  const rotate = Effect.fn("Logins.rotate")(function* (caller: Actor) {
    const owner = yield* ownerOf(roster, caller)
    const token = yield* minted(owner.name).pipe(Effect.mapError(() => unsaved))
    yield* Ref.set(ownerToken, Option.some(token))
  })

  return Logins.of({ principals, mintCode, redeem, rotate })
})

export const layer = (roster: Roster) =>
  Layer.effect(
    Principals,
    Effect.map(Effect.service(Logins), (logins) => logins.principals)
  ).pipe(Layer.provideMerge(Layer.effect(Logins, make(roster))))
